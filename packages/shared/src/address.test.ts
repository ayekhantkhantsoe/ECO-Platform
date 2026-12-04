import {
  addressInputSchema,
  addressLines,
  normalizePhoneForCountry,
  validateAddress,
} from './address.js';

const parse = (input: Record<string, unknown>) =>
  validateAddress(addressInputSchema.parse(input));

describe('validateAddress', () => {
  const uae = {
    countryCode: 'ae',
    recipient: 'Lina Haddad',
    phone: '050 123 4567',
    region: 'Dubai',
    area: 'Dubai Marina',
    line1: 'Al Marsa Street, Marina Heights Tower',
    line2: 'Apt 1804',
  };

  it('accepts a UAE address without a postcode and normalises the phone', () => {
    const result = parse({ ...uae, postalCode: '00000', city: 'ignored' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.address.countryCode).toBe('AE');
    expect(result.address.phone).toBe('+971501234567');
    // Fields the UAE form doesn't use are cleared, never stored as fake values.
    expect(result.address.postalCode).toBeNull();
    expect(result.address.city).toBeNull();
  });

  it('requires emirate and area in the UAE and rejects unknown emirates', () => {
    const missing = parse({ ...uae, area: '' });
    expect(missing).toEqual({
      ok: false,
      issues: [{ field: 'area', code: 'required' }],
    });
    const wrong = parse({ ...uae, region: 'Doha' });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok)
      expect(wrong.issues).toContainEqual({ field: 'region', code: 'invalid' });
  });

  it('requires a valid UK postcode and upper-cases it', () => {
    const uk = {
      countryCode: 'GB',
      recipient: 'Sami Haddad',
      phone: '07400 123456',
      line1: 'Flat 3, 12 Kelso Place',
      city: 'London',
    };
    expect(parse({ ...uk, postalCode: 'W8 5Q' })).toEqual({
      ok: false,
      issues: [{ field: 'postalCode', code: 'invalid' }],
    });
    const ok = parse({ ...uk, postalCode: 'w8 5qd' });
    expect(ok.ok && ok.address.postalCode).toBe('W8 5QD');
    expect(ok.ok && ok.address.phone).toBe('+447400123456');
  });

  it('falls back to a generic format for other countries', () => {
    const result = parse({
      countryCode: 'DE',
      recipient: 'Mia',
      phone: '+49 30 901820',
      line1: 'Unter den Linden 1',
      city: 'Berlin',
      postalCode: '10117',
    });
    expect(result.ok).toBe(true);
  });

  it('rejects a phone number that is not valid for the country', () => {
    const result = parse({ ...uae, phone: '123' });
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.issues).toEqual([{ field: 'phone', code: 'invalid' }]);
  });

  it('rejects unknown country codes at the shape check', () => {
    expect(
      addressInputSchema.safeParse({ ...uae, countryCode: 'XX' }).success,
    ).toBe(false);
  });
});

describe('addressLines', () => {
  it('prints addresses in the country order', () => {
    expect(
      addressLines({
        countryCode: 'AE',
        recipient: 'Lina',
        phone: '+971501234567',
        line1: 'Al Marsa Street',
        line2: 'Apt 1804',
        area: 'Dubai Marina',
        region: 'Dubai',
      }),
    ).toEqual(['Apt 1804, Al Marsa Street', 'Dubai Marina', 'Dubai']);
    expect(
      addressLines({
        countryCode: 'US',
        recipient: 'Ann',
        phone: '+12125550100',
        line1: '1 Main St',
        city: 'New York',
        region: 'NY',
        postalCode: '10001',
      }),
    ).toEqual(['1 Main St', 'New York, NY 10001']);
  });
});

describe('normalizePhoneForCountry', () => {
  it('accepts international format for any country', () => {
    expect(normalizePhoneForCountry('+44 7400 123456', 'AE')).toBe(
      '+447400123456',
    );
  });
});
