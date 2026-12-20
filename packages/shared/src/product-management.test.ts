import { describe, expect, it } from 'vitest';

import { productInputSchema } from './product-management.js';

const valid = {
  name: { en: 'Linen shirt' },
  description: {},
  categoryId: '11111111-1111-4111-8111-111111111111',
  brand: null,
  status: 'DRAFT' as const,
  variants: [{ options: { Size: 'M' }, priceMinor: 12000, stock: 3 }],
};

describe('productInputSchema', () => {
  it('accepts a simple product', () => {
    expect(productInputSchema.safeParse(valid).success).toBe(true);
  });

  it('needs a name, a category and at least one variant', () => {
    for (const bad of [
      { ...valid, name: { en: '' } },
      { ...valid, categoryId: 'shirts' },
      { ...valid, variants: [] },
      { ...valid, status: 'LIVE' },
    ]) {
      expect(productInputSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('only accepts a real former price (higher than the price)', () => {
    const variant = (compareAtMinor: number) => ({
      ...valid,
      variants: [{ ...valid.variants[0], compareAtMinor }],
    });
    expect(productInputSchema.safeParse(variant(15000)).success).toBe(true);
    expect(productInputSchema.safeParse(variant(12000)).success).toBe(false);
    expect(productInputSchema.safeParse(variant(9000)).success).toBe(false);
  });

  it('keeps prices and stock sane', () => {
    for (const patch of [
      { priceMinor: 0 },
      { priceMinor: 12.5 },
      { priceMinor: 99_999_999 },
      { stock: -1 },
    ]) {
      const bad = { ...valid, variants: [{ ...valid.variants[0], ...patch }] };
      expect(productInputSchema.safeParse(bad).success).toBe(false);
    }
  });
});
