import { describe, expect, it } from 'vitest';

import {
  checkoutInputSchema,
  DELIVERY_FEE_MINOR,
  NEXT_FULFILLMENT,
} from './orders.js';

const valid = {
  addressId: '11111111-1111-4111-8111-111111111111',
  idempotencyKey: 'attempt-12345678',
  expectedTotalMinor: 11500,
};

describe('checkoutInputSchema', () => {
  it('accepts a normal request', () => {
    expect(checkoutInputSchema.safeParse(valid).success).toBe(true);
  });

  it('needs a real address id, a key and a positive whole total', () => {
    for (const bad of [
      { ...valid, addressId: 'home' },
      { ...valid, idempotencyKey: 'short' },
      { ...valid, expectedTotalMinor: 0 },
      { ...valid, expectedTotalMinor: 100.5 },
    ]) {
      expect(checkoutInputSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('fulfilment steps', () => {
  it('only move forward, one step at a time', () => {
    expect(NEXT_FULFILLMENT.UNFULFILLED).toBe('PACKING');
    expect(NEXT_FULFILLMENT.PACKING).toBe('SHIPPED');
    expect(NEXT_FULFILLMENT.SHIPPED).toBe('DELIVERED');
    expect(NEXT_FULFILLMENT.DELIVERED).toBeUndefined();
    expect(NEXT_FULFILLMENT.CANCELED).toBeUndefined();
  });

  it('has a delivery fee above the minimum charge on its own', () => {
    expect(DELIVERY_FEE_MINOR).toBeGreaterThan(0);
  });
});
