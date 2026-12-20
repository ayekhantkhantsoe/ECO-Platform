import { describe, expect, it } from 'vitest';

import { sellerApplicationSchema } from './seller-application.js';

const valid = {
  shopName: 'Casa Lino',
  businessType: 'COMPANY' as const,
  phone: '+971 50 123 4567',
  licenseNumber: 'DED-123',
  categoryIds: ['11111111-1111-4111-8111-111111111111'],
  samples: [{ name: 'Linen shirt' }, { name: 'Tote bag' }, { name: 'Scarf' }],
  acceptedTerms: true as const,
};

describe('sellerApplicationSchema', () => {
  it('accepts a complete application', () => {
    expect(sellerApplicationSchema.safeParse(valid).success).toBe(true);
  });

  it('does not need a licence number (anyone may sell)', () => {
    const { licenseNumber: _omit, ...withoutLicence } = valid;
    expect(sellerApplicationSchema.safeParse(withoutLicence).success).toBe(
      true,
    );
  });

  it('needs the rules ticked, a category and at least 3 examples', () => {
    for (const bad of [
      { ...valid, acceptedTerms: false },
      { ...valid, categoryIds: [] },
      { ...valid, samples: valid.samples.slice(0, 2) },
      { ...valid, samples: [...valid.samples, ...valid.samples] },
      { ...valid, phone: 'call me' },
    ]) {
      expect(sellerApplicationSchema.safeParse(bad).success).toBe(false);
    }
  });
});
