import { describe, expect, it } from 'vitest';

import { commissionFor, commissionReversal } from './commission.js';

describe('commission', () => {
  it('is 10% of the items', () => {
    expect(commissionFor(12345)).toBe(1235);
  });

  it('gives back exactly what was taken when a line returns in parts', () => {
    const line = { commissionMinor: 100, ordered: 3 };
    const parts = [0, 1, 2].map((alreadyReturned) =>
      commissionReversal({ ...line, alreadyReturned, quantity: 1 }),
    );
    expect(parts.reduce((a, b) => a + b)).toBe(100);
  });
});
