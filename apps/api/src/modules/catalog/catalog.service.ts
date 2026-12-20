import {
  MAX_LINE_QUANTITY,
  money,
  type CategoryNode,
  type CategoryRef,
  type Facets,
  type FacetValue,
  type Localized,
  type ProductCard,
  type ProductDetail,
  type ProductImage,
  type ProductList,
  type ShopRef,
  type ShopSummary,
  type StockStatus,
  type VariantView,
  type Money,
} from '@eco/shared';
import { Injectable, NotFoundException } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PAGE_SIZE, type ListQuery } from './catalog.schemas.js';
import { suggestQuery, tokenize } from './suggest.js';

/** Variants with this many units or fewer show "Only N left". */
export const LOW_STOCK = 3;
/**
 * Most matches a list query sorts in memory. Plenty for the launch catalog; past this,
 * move sorting/paging into SQL (see docs/ARCHITECTURE.md, Catalog).
 */
const MATCH_CAP = 2000;
const VOCABULARY_TTL_MS = 5 * 60_000;

/**
 * Customers only see products that are ACTIVE in a shop that is ACTIVE (D01a): a pending,
 * suspended or closed shop hides all its products at once without changing them.
 */
export const VISIBLE_PRODUCT = {
  status: 'ACTIVE',
  hiddenAt: null,
  shop: { status: 'ACTIVE' },
} as const satisfies Prisma.ProductWhereInput;

export const SHOP_REF_SELECT = {
  id: true,
  slug: true,
  name: true,
} as const satisfies Prisma.ShopSelect;

const CARD_SELECT = {
  id: true,
  slug: true,
  name: true,
  brand: true,
  images: true,
  shop: { select: SHOP_REF_SELECT },
  variants: {
    select: {
      priceMinor: true,
      compareAtMinor: true,
      currency: true,
      stock: true,
      options: true,
    },
  },
} as const satisfies Prisma.ProductSelect;

type CardRow = Prisma.ProductGetPayload<{ select: typeof CARD_SELECT }>;

@Injectable()
export class CatalogService {
  private vocabularyCache: { words: Set<string>; at: number } | undefined;

  constructor(private readonly prisma: PrismaService) {}

  // ── Lists (C1, C2, C3) ──────────────────────────────────────────────

  async listProducts(query: ListQuery): Promise<ProductList> {
    const [category, shop] = await Promise.all([
      query.category ? this.findCategory(query.category) : null,
      query.shop ? this.findShop(query.shop) : null,
    ]);
    const terms = query.q ? tokenize(query.q).slice(0, 5) : [];

    // `base` = search + category + shop. Facets are counted on it, so choosing a size
    // doesn't hide the other sizes.
    const base: Prisma.ProductWhereInput = {
      ...VISIBLE_PRODUCT,
      ...(shop ? { shopId: shop.id } : {}),
      ...(category ? { categoryId: { in: category.ids } } : {}),
      ...(terms.length ? { AND: terms.map(matchTerm) } : {}),
    };
    const variant = variantFilter(query);
    const where: Prisma.ProductWhereInput = {
      ...base,
      ...(query.brand.length ? { brand: { in: query.brand } } : {}),
      ...(variant ? { variants: { some: variant } } : {}),
    };

    const [matches, facets] = await Promise.all([
      this.prisma.product.findMany({
        where,
        select: {
          id: true,
          createdAt: true,
          priceFromMinor: true,
          name: true,
          brand: true,
        },
        take: MATCH_CAP,
      }),
      this.facets(base),
    ]);

    const sorted = sortMatches(matches, query.sort, terms);
    const pageIds = sorted.slice(0, query.page * PAGE_SIZE).map((m) => m.id);
    const rows = pageIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: pageIds } },
          select: CARD_SELECT,
        })
      : [];
    const byId = new Map(rows.map((r) => [r.id, r]));

    return {
      items: pageIds.flatMap((id) => {
        const row = byId.get(id);
        return row ? [toCard(row)] : [];
      }),
      total: matches.length,
      page: query.page,
      pageSize: PAGE_SIZE,
      hasMore: matches.length > pageIds.length,
      facets,
      suggestion:
        matches.length === 0 && query.q
          ? suggestQuery(query.q, await this.vocabulary())
          : null,
      category: category?.ref ?? null,
      shop,
    };
  }

  private async facets(base: Prisma.ProductWhereInput): Promise<Facets> {
    const rows = await this.prisma.product.findMany({
      where: base,
      select: {
        brand: true,
        variants: {
          select: { options: true, priceMinor: true, currency: true },
        },
      },
      take: MATCH_CAP,
    });

    const sizes = new Map<string, number>();
    const colors = new Map<string, number>();
    const brands = new Map<string, number>();
    let min: Money | null = null;
    let max: Money | null = null;

    for (const row of rows) {
      if (row.brand) bump(brands, row.brand);
      // Count products, not variants: "Size M (18)" means 18 products come in M.
      const productSizes = new Set<string>();
      const productColors = new Set<string>();
      for (const v of row.variants) {
        const options = asOptions(v.options);
        if (options.size) productSizes.add(options.size);
        if (options.color) productColors.add(options.color);
        if (!min || v.priceMinor < min.amountMinor)
          min = money(v.priceMinor, v.currency);
        if (!max || v.priceMinor > max.amountMinor)
          max = money(v.priceMinor, v.currency);
      }
      productSizes.forEach((s) => bump(sizes, s));
      productColors.forEach((c) => bump(colors, c));
    }

    return {
      sizes: sortSizes(toFacet(sizes)),
      colors: toFacet(colors).sort(
        (a, b) => b.count - a.count || a.value.localeCompare(b.value),
      ),
      brands: toFacet(brands).sort(
        (a, b) => b.count - a.count || a.value.localeCompare(b.value),
      ),
      price: min && max ? { min, max } : null,
    };
  }

  /** Words customers could mean: product names (en + ar), brands, shop and category names. */
  private async vocabulary(): Promise<Set<string>> {
    if (
      this.vocabularyCache &&
      Date.now() - this.vocabularyCache.at < VOCABULARY_TTL_MS
    ) {
      return this.vocabularyCache.words;
    }
    const [products, categories] = await Promise.all([
      this.prisma.product.findMany({
        where: VISIBLE_PRODUCT,
        select: { name: true, brand: true, shop: { select: { name: true } } },
        take: MATCH_CAP,
      }),
      this.prisma.category.findMany({ select: { name: true } }),
    ]);
    const words = new Set<string>();
    const add = (text: string | null | undefined) =>
      text && tokenize(text).forEach((w) => words.add(w));
    for (const p of products) {
      Object.values(asLocalized(p.name)).forEach(add);
      add(p.brand);
      add(p.shop.name);
    }
    for (const c of categories) Object.values(asLocalized(c.name)).forEach(add);
    this.vocabularyCache = { words, at: Date.now() };
    return words;
  }

  // ── Shops (D01a) ────────────────────────────────────────────────────

  /** A shop customers can see. Pending, suspended and closed shops are "not found". */
  private async findShop(slug: string): Promise<ShopSummary> {
    const shop = await this.prisma.shop.findFirst({
      where: { slug, status: 'ACTIVE' },
      select: { ...SHOP_REF_SELECT, description: true, logoUrl: true },
    });
    if (!shop) throw new NotFoundException();
    return {
      ...shopRef(shop),
      description: asLocalized(shop.description),
      logoUrl: shop.logoUrl,
    };
  }

  // ── Categories ──────────────────────────────────────────────────────

  async categoryTree(): Promise<CategoryNode[]> {
    const all = await this.prisma.category.findMany({
      select: { id: true, slug: true, name: true, parentId: true },
      orderBy: [{ position: 'asc' }, { slug: 'asc' }],
    });
    const nodes = new Map<string, CategoryNode>(
      all.map((c) => [
        c.id,
        { id: c.id, slug: c.slug, name: asLocalized(c.name), children: [] },
      ]),
    );
    const roots: CategoryNode[] = [];
    for (const c of all) {
      const node = nodes.get(c.id)!;
      const parent = c.parentId ? nodes.get(c.parentId) : undefined;
      (parent ? parent.children : roots).push(node);
    }
    return roots;
  }

  /** The category and every category below it, so "Fashion" includes "Shirts". */
  private async findCategory(slug: string) {
    const all = await this.prisma.category.findMany({
      select: { id: true, slug: true, name: true, parentId: true },
    });
    const root = all.find((c) => c.slug === slug);
    if (!root) throw new NotFoundException();
    const ids = [root.id];
    for (let i = 0; i < ids.length; i++) {
      for (const c of all) if (c.parentId === ids[i]) ids.push(c.id);
    }
    return {
      ids,
      ref: { id: root.id, slug: root.slug, name: asLocalized(root.name) },
    };
  }

  // ── Product detail (S2, S9) ─────────────────────────────────────────

  async findBySlug(slug: string): Promise<ProductDetail | null> {
    const product = await this.prisma.product.findFirst({
      where: { slug, ...VISIBLE_PRODUCT },
      include: {
        variants: { orderBy: { createdAt: 'asc' } },
        category: { include: { parent: true } },
        shop: { select: SHOP_REF_SELECT },
      },
    });
    if (!product) return null;

    const optionNames: string[] = [];
    const variants: VariantView[] = product.variants.map((v) => {
      const options = asOptions(v.options);
      Object.keys(options).forEach((k) => {
        if (!optionNames.includes(k)) optionNames.push(k);
      });
      const status = stockStatus(v.stock);
      return {
        id: v.id,
        sku: v.sku,
        options,
        price: money(v.priceMinor, v.currency),
        compareAt: genuineCompareAt(v.priceMinor, v.compareAtMinor, v.currency),
        stockStatus: status,
        fewLeft: status === 'LOW_STOCK' ? v.stock : null,
        maxQuantity: Math.max(0, Math.min(v.stock, MAX_LINE_QUANTITY)),
      };
    });

    // Postgres jsonb doesn't keep key order, so show colour before size and the rest after.
    optionNames.sort(
      (a, b) => optionRank(a) - optionRank(b) || a.localeCompare(b),
    );

    const category = product.category;
    return {
      id: product.id,
      slug: product.slug,
      name: asLocalized(product.name),
      description: asLocalized(product.description),
      brand: product.brand,
      shop: shopRef(product.shop),
      images: asImages(product.images),
      category: category
        ? {
            ...categoryRef(category),
            parent: category.parent ? categoryRef(category.parent) : null,
          }
        : null,
      optionNames,
      variants,
    };
  }

  /** Keeps Product.priceFromMinor equal to its cheapest variant. Call after changing variants. */
  async refreshPriceFrom(productId: string): Promise<void> {
    const { _min } = await this.prisma.productVariant.aggregate({
      where: { productId },
      _min: { priceMinor: true },
    });
    await this.prisma.product.update({
      where: { id: productId },
      data: { priceFromMinor: _min.priceMinor ?? 0 },
    });
  }
}

// ── Helpers (exported for tests) ──────────────────────────────────────

export function matchTerm(term: string): Prisma.ProductWhereInput {
  const json = (locale: string) => ({
    name: {
      path: [locale],
      string_contains: term,
      mode: 'insensitive' as const,
    },
  });
  return {
    OR: [
      json('en'),
      json('ar'),
      { brand: { contains: term, mode: 'insensitive' } },
      { shop: { is: { name: { contains: term, mode: 'insensitive' } } } },
      {
        category: {
          is: {
            OR: [
              {
                name: {
                  path: ['en'],
                  string_contains: term,
                  mode: 'insensitive',
                },
              },
              {
                name: {
                  path: ['ar'],
                  string_contains: term,
                  mode: 'insensitive',
                },
              },
            ],
          },
        },
      },
    ],
  };
}

export function variantFilter(
  query: ListQuery,
): Prisma.ProductVariantWhereInput | null {
  const and: Prisma.ProductVariantWhereInput[] = [];
  const option = (key: string, values: string[]) =>
    values.length
      ? and.push({
          OR: values.map((value) => ({
            options: { path: [key], equals: value },
          })),
        })
      : undefined;
  option('size', query.size);
  option('color', query.color);
  if (query.priceMin !== undefined)
    and.push({ priceMinor: { gte: query.priceMin } });
  if (query.priceMax !== undefined)
    and.push({ priceMinor: { lte: query.priceMax } });
  if (query.inStock) and.push({ stock: { gt: 0 } });
  // One variant must satisfy every condition: "Sand, size M, in stock" is a single variant.
  return and.length ? { AND: and } : null;
}

type Match = {
  id: string;
  createdAt: Date;
  priceFromMinor: number;
  name: unknown;
  brand: string | null;
};

export function sortMatches(
  matches: Match[],
  sort: ListQuery['sort'],
  terms: string[],
): Match[] {
  const newest = (a: Match, b: Match) =>
    b.createdAt.getTime() - a.createdAt.getTime();
  const copy = [...matches];
  switch (sort) {
    case 'price_asc':
      return copy.sort(
        (a, b) => a.priceFromMinor - b.priceFromMinor || newest(a, b),
      );
    case 'price_desc':
      return copy.sort(
        (a, b) => b.priceFromMinor - a.priceFromMinor || newest(a, b),
      );
    case 'newest':
      return copy.sort(newest);
    case 'relevance':
      if (!terms.length) return copy.sort(newest);
      return copy.sort(
        (a, b) => relevance(b, terms) - relevance(a, terms) || newest(a, b),
      );
  }
}

/** Name matches beat brand/category matches; a name that starts with the term ranks first. */
function relevance(match: Match, terms: string[]): number {
  const names = Object.values(asLocalized(match.name)).map((n) =>
    n.toLocaleLowerCase(),
  );
  let score = 0;
  for (const term of terms) {
    if (names.some((n) => n.startsWith(term))) score += 3;
    else if (names.some((n) => n.includes(term))) score += 2;
    else if (match.brand?.toLocaleLowerCase().includes(term)) score += 1;
  }
  return score;
}

export function toCard(row: CardRow): ProductCard {
  const inStock = row.variants.filter((v) => v.stock > 0);
  const pool = inStock.length ? inStock : row.variants;
  const cheapest = pool.reduce<(typeof pool)[number] | undefined>(
    (best, v) => (!best || v.priceMinor < best.priceMinor ? v : best),
    undefined,
  );
  const colors = new Set(
    row.variants.map((v) => asOptions(v.options).color).filter(Boolean),
  );
  const units = inStock.reduce((sum, v) => sum + v.stock, 0);
  return {
    id: row.id,
    slug: row.slug,
    name: asLocalized(row.name),
    brand: row.brand,
    shop: shopRef(row.shop),
    image: asImages(row.images)[0] ?? null,
    price: money(cheapest?.priceMinor ?? 0, cheapest?.currency),
    compareAt: cheapest
      ? genuineCompareAt(
          cheapest.priceMinor,
          cheapest.compareAtMinor,
          cheapest.currency,
        )
      : null,
    colorCount: colors.size,
    inStock: units > 0,
    fewLeft: units > 0 && units <= LOW_STOCK ? units : null,
  };
}

export function stockStatus(stock: number): StockStatus {
  if (stock <= 0) return 'OUT_OF_STOCK';
  return stock <= LOW_STOCK ? 'LOW_STOCK' : 'IN_STOCK';
}

/** A former price is only shown when it is really higher than today's price. */
function genuineCompareAt(
  price: number,
  compareAt: number | null,
  currency: Money['currency'],
): Money | null {
  return compareAt && compareAt > price ? money(compareAt, currency) : null;
}

const OPTION_ORDER = ['color', 'size'];
function optionRank(name: string): number {
  const i = OPTION_ORDER.indexOf(name);
  return i === -1 ? OPTION_ORDER.length : i;
}

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
function sortSizes(values: FacetValue[]): FacetValue[] {
  const rank = (v: string) => {
    const i = SIZE_ORDER.indexOf(v.toUpperCase());
    return i === -1 ? SIZE_ORDER.length : i;
  };
  return values.sort(
    (a, b) =>
      rank(a.value) - rank(b.value) ||
      a.value.localeCompare(b.value, 'en', { numeric: true }),
  );
}

function bump(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}
function toFacet(map: Map<string, number>): FacetValue[] {
  return [...map].map(([value, count]) => ({ value, count }));
}

export function asLocalized(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (e): e is [string, string] => typeof e[1] === 'string',
    ),
  );
}
export function asOptions(value: unknown): Record<string, string> {
  return asLocalized(value);
}
function asImages(value: unknown): ProductImage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) =>
    item &&
    typeof item === 'object' &&
    typeof (item as { url?: unknown }).url === 'string'
      ? [
          {
            url: (item as { url: string }).url,
            alt: asLocalized((item as { alt?: unknown }).alt) as Localized,
          },
        ]
      : [],
  );
}
export function shopRef(s: {
  id: string;
  slug: string;
  name: string;
}): ShopRef {
  return { id: s.id, slug: s.slug, name: s.name };
}
function categoryRef(c: {
  id: string;
  slug: string;
  name: unknown;
}): CategoryRef {
  return { id: c.id, slug: c.slug, name: asLocalized(c.name) };
}
