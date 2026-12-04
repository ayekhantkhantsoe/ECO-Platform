import { NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../../prisma/prisma.service.js';
import { listQuerySchema } from './catalog.schemas.js';
import {
  CatalogService,
  sortMatches,
  stockStatus,
  toCard,
  variantFilter,
} from './catalog.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const q = (input: Record<string, unknown> = {}) => listQuerySchema.parse(input);

function variant(over: Record<string, unknown> = {}) {
  return {
    priceMinor: 18900,
    compareAtMinor: null,
    currency: 'AED' as const,
    stock: 10,
    options: { color: 'Sand', size: 'M' },
    ...over,
  };
}

describe('listQuerySchema', () => {
  it('accepts single and repeated filters', () => {
    const parsed = q({
      size: 'M',
      color: ['Sand', 'Sage'],
      inStock: 'true',
      page: '2',
    });
    expect(parsed).toMatchObject({
      size: ['M'],
      color: ['Sand', 'Sage'],
      brand: [],
      inStock: true,
      sort: 'relevance',
      page: 2,
    });
  });
});

describe('variantFilter', () => {
  it('puts every variant condition on the same variant', () => {
    expect(
      variantFilter(
        q({ size: ['M', 'L'], priceMin: '10000', inStock: 'true' }),
      ),
    ).toEqual({
      AND: [
        {
          OR: [
            { options: { path: ['size'], equals: 'M' } },
            { options: { path: ['size'], equals: 'L' } },
          ],
        },
        { priceMinor: { gte: 10000 } },
        { stock: { gt: 0 } },
      ],
    });
    expect(variantFilter(q())).toBeNull();
  });
});

describe('sortMatches', () => {
  const at = (d: number) => new Date(2026, 0, d);
  const matches = [
    {
      id: 'a',
      createdAt: at(1),
      priceFromMinor: 300,
      name: { en: 'Woven tote' },
      brand: 'Linen Co',
    },
    {
      id: 'b',
      createdAt: at(2),
      priceFromMinor: 100,
      name: { en: 'Relaxed linen shirt' },
      brand: null,
    },
    {
      id: 'c',
      createdAt: at(3),
      priceFromMinor: 200,
      name: { en: 'Linen trousers' },
      brand: null,
    },
  ];
  const ids = (list: { id: string }[]) => list.map((m) => m.id);

  it('ranks names starting with the term first, then name matches, then brand', () => {
    expect(ids(sortMatches(matches, 'relevance', ['linen']))).toEqual([
      'c',
      'b',
      'a',
    ]);
  });
  it('sorts by price and by date', () => {
    expect(ids(sortMatches(matches, 'price_asc', []))).toEqual(['b', 'c', 'a']);
    expect(ids(sortMatches(matches, 'price_desc', []))).toEqual([
      'a',
      'c',
      'b',
    ]);
    expect(ids(sortMatches(matches, 'newest', []))).toEqual(['c', 'b', 'a']);
  });
});

describe('toCard', () => {
  const row = (variants: ReturnType<typeof variant>[]) => ({
    id: 'p1',
    slug: 'linen-shirt',
    name: { en: 'Linen shirt', ar: 'قميص كتان' },
    brand: 'ECO Studio',
    images: [
      { url: 'https://img/1.jpg', alt: { en: 'Front' } },
      { nope: true },
    ],
    variants,
  });

  it('shows the cheapest in-stock price and a genuine former price', () => {
    const card = toCard(
      row([
        variant({ priceMinor: 15900, compareAtMinor: 19900, stock: 0 }),
        variant({
          priceMinor: 18900,
          compareAtMinor: 18900,
          options: { color: 'Sage' },
        }),
      ]),
    );
    expect(card.price).toEqual({ amountMinor: 18900, currency: 'AED' });
    // compareAt equal to price is not a discount.
    expect(card.compareAt).toBeNull();
    expect(card.colorCount).toBe(2);
    expect(card.image).toEqual({
      url: 'https://img/1.jpg',
      alt: { en: 'Front' },
    });
    expect(card.inStock).toBe(true);
    expect(card.fewLeft).toBeNull();
  });

  it('says how few are left and when nothing is in stock', () => {
    expect(toCard(row([variant({ stock: 2 })])).fewLeft).toBe(2);
    expect(toCard(row([variant({ stock: 0 })]))).toMatchObject({
      inStock: false,
      fewLeft: null,
    });
  });
});

describe('stockStatus', () => {
  it('maps stock to a status', () => {
    expect(stockStatus(0)).toBe('OUT_OF_STOCK');
    expect(stockStatus(3)).toBe('LOW_STOCK');
    expect(stockStatus(4)).toBe('IN_STOCK');
  });
});

describe('CatalogService.listProducts', () => {
  function setup() {
    const product = { findMany: vi.fn() };
    const category = { findMany: vi.fn().mockResolvedValue([]) };
    const service = new CatalogService({
      product,
      category,
    } as unknown as PrismaService);
    return { service, product, category };
  }

  it('returns the first page, facets and hasMore', async () => {
    const { service, product } = setup();
    const matches = Array.from({ length: 30 }, (_, i) => ({
      id: `p${i}`,
      createdAt: new Date(2026, 0, 30 - i),
      priceFromMinor: 100,
      name: { en: `Item ${i}` },
      brand: null,
    }));
    product.findMany
      .mockResolvedValueOnce(matches) // matches
      .mockResolvedValueOnce([
        {
          brand: 'ECO Studio',
          variants: [variant(), variant({ options: { size: 'S' } })],
        },
        { brand: 'ECO Studio', variants: [variant({ priceMinor: 9900 })] },
      ]) // facets
      .mockImplementationOnce(({ where }) =>
        (where.id.in as string[]).map((id) => ({
          id,
          slug: id,
          name: { en: id },
          brand: null,
          images: [],
          variants: [variant()],
        })),
      );

    const result = await service.listProducts(q());

    expect(result.items).toHaveLength(24);
    expect(result.items[0].id).toBe('p0');
    expect(result).toMatchObject({
      total: 30,
      hasMore: true,
      suggestion: null,
    });
    expect(result.facets).toEqual({
      sizes: [
        { value: 'S', count: 1 },
        { value: 'M', count: 2 },
      ],
      colors: [{ value: 'Sand', count: 2 }],
      brands: [{ value: 'ECO Studio', count: 2 }],
      price: {
        min: { amountMinor: 9900, currency: 'AED' },
        max: { amountMinor: 18900, currency: 'AED' },
      },
    });
  });

  it('suggests a spelling when a search finds nothing', async () => {
    const { service, product, category } = setup();
    product.findMany
      .mockResolvedValueOnce([]) // matches
      .mockResolvedValueOnce([]) // facets
      .mockResolvedValueOnce([{ name: { en: 'Linen shirt' }, brand: null }]); // vocabulary
    category.findMany.mockResolvedValue([{ name: { en: 'Shirts' } }]);

    const result = await service.listProducts(q({ q: 'linnen shirt' }));
    expect(result.suggestion).toBe('linen shirt');
    expect(result.items).toEqual([]);
  });

  it('includes sub-categories and 404s an unknown category', async () => {
    const { service, product, category } = setup();
    category.findMany.mockResolvedValue([
      {
        id: 'fashion',
        slug: 'fashion',
        name: { en: 'Fashion' },
        parentId: null,
      },
      {
        id: 'shirts',
        slug: 'shirts',
        name: { en: 'Shirts' },
        parentId: 'fashion',
      },
      { id: 'home', slug: 'home', name: { en: 'Home' }, parentId: null },
    ]);
    product.findMany.mockResolvedValue([]);

    const result = await service.listProducts(q({ category: 'fashion' }));
    expect(product.findMany.mock.calls[0][0].where.categoryId).toEqual({
      in: ['fashion', 'shirts'],
    });
    expect(result.category).toEqual({
      id: 'fashion',
      slug: 'fashion',
      name: { en: 'Fashion' },
    });

    await expect(
      service.listProducts(q({ category: 'nope' })),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
