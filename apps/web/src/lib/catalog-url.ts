import type { CatalogParams } from './catalog-api';

type Query = Record<string, string | string[]>;

/** The page URL's query for a set of filters (prices stay in AED). */
export function toQuery(
  params: CatalogParams,
  overrides: Partial<CatalogParams> = {},
): Query {
  const p = { ...params, ...overrides };
  const query: Query = {};
  if (p.q) query.q = p.q;
  if (p.min) query.min = p.min;
  if (p.max) query.max = p.max;
  if (p.size.length) query.size = p.size;
  if (p.color.length) query.color = p.color;
  if (p.brand.length) query.brand = p.brand;
  if (p.inStock) query.stock = '1';
  if (p.sort && p.sort !== 'relevance') query.sort = p.sort;
  if (p.page > 1) query.page = String(p.page);
  return query;
}

/** Same filters with one value taken out — for the "remove filter" chips. Resets paging. */
export function without(
  params: CatalogParams,
  key: 'size' | 'color' | 'brand' | 'price' | 'inStock',
  value?: string,
): Query {
  const base = { ...params, page: 1 };
  switch (key) {
    case 'price':
      return toQuery(base, { min: undefined, max: undefined });
    case 'inStock':
      return toQuery(base, { inStock: false });
    default:
      return toQuery(base, { [key]: params[key].filter((v) => v !== value) });
  }
}

export function hasFilters(p: CatalogParams): boolean {
  return Boolean(
    p.min ||
    p.max ||
    p.size.length ||
    p.color.length ||
    p.brand.length ||
    p.inStock,
  );
}
