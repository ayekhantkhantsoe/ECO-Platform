import type { CategoryNode, ProductDetail, ProductList } from '@eco/shared';

import { api, ApiError } from '@/lib/api-client';

/** Filters as they appear in the page URL (prices in AED, not fils). */
export type CatalogParams = {
  q?: string;
  category?: string;
  /** Seller's shop slug (from the /shops/<slug> path, not the query). */
  shop?: string;
  min?: string;
  max?: string;
  size: string[];
  color: string[];
  brand: string[];
  inStock: boolean;
  sort?: string;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const list = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);
const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

export function readCatalogParams(
  raw: RawParams,
  category?: string,
  shop?: string,
): CatalogParams {
  const page = Number(one(raw.page));
  return {
    q: one(raw.q),
    category,
    shop,
    min: one(raw.min),
    max: one(raw.max),
    size: list(raw.size),
    color: list(raw.color),
    brand: list(raw.brand),
    inStock: one(raw.stock) === '1',
    sort: one(raw.sort),
    page: Number.isInteger(page) && page > 1 ? Math.min(page, 10) : 1,
  };
}

/** AED from the URL → fils for the API. Ignores anything that isn't a plain amount. */
function toMinor(value?: string): string | undefined {
  if (!value || !/^\d{1,7}(\.\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ''] = value.split('.');
  return String(Number(whole) * 100 + Number(fraction.padEnd(2, '0')));
}

export function getProducts(params: CatalogParams): Promise<ProductList> {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.category) search.set('category', params.category);
  if (params.shop) search.set('shop', params.shop);
  const priceMin = toMinor(params.min);
  const priceMax = toMinor(params.max);
  if (priceMin) search.set('priceMin', priceMin);
  if (priceMax) search.set('priceMax', priceMax);
  params.size.forEach((v) => search.append('size', v));
  params.color.forEach((v) => search.append('color', v));
  params.brand.forEach((v) => search.append('brand', v));
  if (params.inStock) search.set('inStock', 'true');
  if (params.sort) search.set('sort', params.sort);
  if (params.page > 1) search.set('page', String(params.page));
  return api<ProductList>(`/catalog/products?${search}`, { cache: 'no-store' });
}

/** null when the product doesn't exist or isn't on sale. */
export async function getProduct(slug: string): Promise<ProductDetail | null> {
  try {
    return await api<ProductDetail>(
      `/catalog/products/${encodeURIComponent(slug)}`,
      {
        cache: 'no-store',
      },
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function getCategories(): Promise<CategoryNode[]> {
  return api<CategoryNode[]>('/catalog/categories', { cache: 'no-store' });
}
