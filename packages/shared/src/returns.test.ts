import { describe, expect, it } from 'vitest';

import {
  RETURN_WINDOW_DAYS,
  createReturnSchema,
  returnDeadline,
  returnRefundMinor,
  returnShippingPayer,
} from './returns.js';

describe('returns rules', () => {
  it('gives 7 days after delivery', () => {
    const at = new Date('2026-12-01T10:00:00Z');
    expect(RETURN_WINDOW_DAYS).toBe(7);
    expect(returnDeadline(at).toISOString()).toBe('2026-12-08T10:00:00.000Z');
  });

  it('the seller pays shipping unless the customer changed their mind', () => {
    expect(returnShippingPayer('FAULTY')).toBe('SELLER');
    expect(returnShippingPayer('WRONG_ITEM')).toBe('SELLER');
    expect(returnShippingPayer('NOT_AS_DESCRIBED')).toBe('SELLER');
    expect(returnShippingPayer('CHANGED_MIND')).toBe('CUSTOMER');
  });

  it('refunds delivery only for seller fault on a full return', () => {
    const lines = [{ unitPriceMinor: 2500, quantity: 2 }];
    const base = { lines, deliveryMinor: 1500 };
    expect(
      returnRefundMinor({ ...base, reason: 'FAULTY', returnsEverything: true }),
    ).toBe(6500);
    expect(
      returnRefundMinor({
        ...base,
        reason: 'FAULTY',
        returnsEverything: false,
      }),
    ).toBe(5000);
    expect(
      returnRefundMinor({
        ...base,
        reason: 'CHANGED_MIND',
        returnsEverything: true,
      }),
    ).toBe(5000);
  });

  it('validates a request', () => {
    const ok = {
      shopOrderId: crypto.randomUUID(),
      reason: 'FAULTY',
      note: 'broken',
      items: [{ orderItemId: crypto.randomUUID(), quantity: 1 }],
    };
    expect(createReturnSchema.safeParse(ok).success).toBe(true);
    expect(createReturnSchema.safeParse({ ...ok, items: [] }).success).toBe(
      false,
    );
    expect(
      createReturnSchema.safeParse({ ...ok, reason: 'BORED' }).success,
    ).toBe(false);
    expect(createReturnSchema.safeParse({ ...ok, note: '  ' }).success).toBe(
      false,
    );
  });
});
