import type { Money } from './money.js';

/**
 * Response shapes of the catalog API (apps/api/src/modules/catalog). Shared so the web app
 * renders exactly what the API returns.
 */

/** Text keyed by locale, e.g. { en: 'Linen shirt', ar: 'قميص كتان' }. The web app picks one. */
export type Localized = Partial<Record<string, string>>;

export type ProductImage = { url: string; alt?: Localized };

/**
 * The seller's shop a product belongs to (marketplace, decision D01a). Shop names are the
 * seller's brand and are not translated.
 */
export type ShopRef = { id: string; slug: string; name: string };

/** Shop header on a shop's product list (/shop?shop=<slug>). */
export type ShopSummary = ShopRef & {
  description: Localized;
  logoUrl: string | null;
};

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

/** C1 product card. */
export type ProductCard = {
  id: string;
  slug: string;
  name: Localized;
  brand: string | null;
  shop: ShopRef;
  image: ProductImage | null;
  /** Lowest price among in-stock variants (all variants if none is in stock). */
  price: Money;
  /** A genuine former price for `price`, if the variant has one. */
  compareAt: Money | null;
  colorCount: number;
  inStock: boolean;
  /** Units left across all variants when it's 3 or fewer ("Only 2 left"). */
  fewLeft: number | null;
};

export type FacetValue = { value: string; count: number };

export type Facets = {
  sizes: FacetValue[];
  colors: FacetValue[];
  brands: FacetValue[];
  price: { min: Money; max: Money } | null;
};

export type ProductList = {
  items: ProductCard[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  facets: Facets;
  /** "Did you mean …?" — only when a search found nothing. */
  suggestion: string | null;
  category: CategoryRef | null;
  /** Set when the list is filtered to one shop. */
  shop: ShopSummary | null;
};

export type CategoryRef = { id: string; slug: string; name: Localized };
export type CategoryNode = CategoryRef & { children: CategoryNode[] };

export type VariantView = {
  id: string;
  sku: string;
  options: Record<string, string>;
  price: Money;
  compareAt: Money | null;
  stockStatus: StockStatus;
  /** Only when LOW_STOCK. Exact stock is not shown otherwise. */
  fewLeft: number | null;
  /** Most units one bag line can hold right now (stock and policy). */
  maxQuantity: number;
};

export type ProductDetail = {
  id: string;
  slug: string;
  name: Localized;
  description: Localized;
  brand: string | null;
  /** "Sold by <shop>" (D01a). */
  shop: ShopRef;
  images: ProductImage[];
  category: (CategoryRef & { parent: CategoryRef | null }) | null;
  /** Option names in display order: colour, size, then any others alphabetically. */
  optionNames: string[];
  variants: VariantView[];
};
