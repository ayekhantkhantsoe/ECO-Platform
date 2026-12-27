import { describe, expect, it } from 'vitest';

import { deliveryFeeFor, shopSettingsSchema } from './shop-settings.js';

describe('delivery fee', () => {
  it('falls back to the platform fee', () => {
    expect(
      deliveryFeeFor(
        { deliveryFeeMinor: null, freeDeliveryOverMinor: null },
        100,
      ),
    ).toBe(1500);
  });

  it('is free from the threshold', () => {
    const s = { deliveryFeeMinor: 2000, freeDeliveryOverMinor: 10000 };
    expect(deliveryFeeFor(s, 9999)).toBe(2000);
    expect(deliveryFeeFor(s, 10000)).toBe(0);
  });

  it('allows a zero fee but not one above the cap', () => {
    const base = { freeDeliveryOverMinor: null };
    expect(
      shopSettingsSchema.safeParse({ ...base, deliveryFeeMinor: 0 }).success,
    ).toBe(true);
    expect(
      shopSettingsSchema.safeParse({ ...base, deliveryFeeMinor: 10001 })
        .success,
    ).toBe(false);
  });
});
