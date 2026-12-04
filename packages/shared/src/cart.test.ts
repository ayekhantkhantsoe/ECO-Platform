import { guestCartSchema, MAX_LINE_QUANTITY } from './cart.js';

describe('guestCartSchema', () => {
  const variantId = '7f1d2c3b-0000-4000-8000-000000000001';

  it('accepts a bag stored on the device', () => {
    expect(
      guestCartSchema.parse({ items: [{ variantId, quantity: 2 }] }),
    ).toEqual({ items: [{ variantId, quantity: 2, savedForLater: false }] });
  });

  it('rejects quantities above the line limit and bad ids', () => {
    expect(
      guestCartSchema.safeParse({
        items: [{ variantId, quantity: MAX_LINE_QUANTITY + 1 }],
      }).success,
    ).toBe(false);
    expect(
      guestCartSchema.safeParse({ items: [{ variantId: 'x', quantity: 1 }] })
        .success,
    ).toBe(false);
  });
});
