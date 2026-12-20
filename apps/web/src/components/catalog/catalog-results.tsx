import { X } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { getProducts, readCatalogParams } from '@/lib/catalog-api';
import { hasFilters, toQuery, without } from '@/lib/catalog-url';
import { pick } from '@/lib/localized';

import { FilterForm } from './filter-form';
import { FilterSheet } from './filter-sheet';
import { NoResults } from './no-results';
import { ProductCard } from './product-card';
import { SortForm } from './sort-form';

type Props = {
  /** Page path without locale: "/shop", "/search", "/category/<slug>" or "/shops/<slug>". */
  pathname: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  category?: string;
  /** A seller's shop page lists only that shop's products (D01a). */
  shop?: string;
};

/** C1 (desktop) / C2 (mobile) / C3 (no results): search, shop and category pages share this. */
export async function CatalogResults({
  pathname,
  searchParams,
  category,
  shop,
}: Props) {
  const t = await getTranslations('catalog');
  const locale = await getLocale();
  const params = readCatalogParams(await searchParams, category, shop);

  let list;
  try {
    list = await getProducts(params);
  } catch (error) {
    // Unknown or malformed category or shop slug (or a shop that isn't open).
    if (
      error instanceof ApiError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    return (
      <div role="alert" className="my-10 rounded-lg border bg-card p-6">
        <p className="font-semibold">{t('loadError')}</p>
        <Button asChild variant="outline" className="mt-4">
          <Link href={{ pathname, query: toQuery(params) }}>{t('retry')}</Link>
        </Button>
      </div>
    );
  }

  const action = `/${locale}${pathname}`;
  const query = toQuery(params);
  const filtersActive = hasFilters(params);
  const activeCount =
    params.size.length +
    params.color.length +
    params.brand.length +
    (params.min || params.max ? 1 : 0) +
    (params.inStock ? 1 : 0);
  const title = params.q
    ? t('resultsFor', { q: params.q })
    : list.shop
      ? list.shop.name
      : list.category
        ? pick(list.category.name, locale).value
        : t('allProducts');
  const shopDescription = list.shop
    ? pick(list.shop.description, locale)
    : null;

  const chips = [
    ...(params.min || params.max
      ? [
          {
            key: 'price',
            label: priceLabel(params.min, params.max, t),
            href: without(params, 'price'),
          },
        ]
      : []),
    ...params.size.map((v) => ({
      key: `size-${v}`,
      label: t('chips.size', { value: v }),
      href: without(params, 'size', v),
    })),
    ...params.color.map((v) => ({
      key: `color-${v}`,
      label: v,
      href: without(params, 'color', v),
    })),
    ...params.brand.map((v) => ({
      key: `brand-${v}`,
      label: v,
      href: without(params, 'brand', v),
    })),
    ...(params.inStock
      ? [
          {
            key: 'stock',
            label: t('filters.inStock'),
            href: without(params, 'inStock'),
          },
        ]
      : []),
  ];
  const clearHref = {
    pathname,
    query: toQuery(
      { ...params, page: 1 },
      {
        min: undefined,
        max: undefined,
        size: [],
        color: [],
        brand: [],
        inStock: false,
      },
    ),
  };

  return (
    <div className="flex flex-col gap-6 py-6 lg:py-8">
      <header className="flex flex-col gap-2">
        {list.shop ? (
          <p className="text-sm font-semibold text-primary">{t('shopLabel')}</p>
        ) : null}
        <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px] lg:leading-10">
          <bdi>{title}</bdi>
        </h1>
        {params.q && list.shop ? (
          <p className="text-muted-foreground">
            <bdi>{list.shop.name}</bdi>
          </p>
        ) : null}
        {shopDescription?.value ? (
          <p
            lang={shopDescription.fallback ? shopDescription.lang : undefined}
            className="max-w-2xl text-muted-foreground"
          >
            {shopDescription.value}
          </p>
        ) : null}
        <p role="status" className="text-muted-foreground">
          {t('count', { count: list.total })}
        </p>
      </header>

      {list.total === 0 && !filtersActive ? (
        <NoResults query={params.q} suggestion={list.suggestion} />
      ) : (
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:gap-10">
          <aside
            aria-labelledby="filters-heading"
            className="hidden w-64 shrink-0 lg:block"
          >
            <div className="mb-5 flex items-baseline justify-between">
              <h2 id="filters-heading" className="text-lg font-semibold">
                {t('filters.title')}
              </h2>
              {filtersActive ? (
                <Link
                  href={clearHref}
                  className="text-sm font-semibold text-primary hover:underline"
                >
                  {t('filters.clearAll')}
                </Link>
              ) : null}
            </div>
            <FilterForm
              action={action}
              facets={list.facets}
              params={params}
              autoApply
            />
          </aside>

          <section
            aria-label={t('productsLabel')}
            className="flex min-w-0 flex-1 flex-col gap-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <FilterSheet
                action={action}
                clearHref={clearHref}
                facets={list.facets}
                params={params}
                activeCount={activeCount}
              />
              <SortForm
                action={action}
                query={query}
                sort={params.sort ?? 'relevance'}
              />
            </div>

            {chips.length ? (
              <ul
                aria-label={t('chips.label')}
                className="flex flex-wrap gap-2"
              >
                {chips.map((chip) => (
                  <li key={chip.key}>
                    <Link
                      href={{ pathname, query: chip.href }}
                      scroll={false}
                      aria-label={t('chips.remove', { label: chip.label })}
                      className="inline-flex h-9 items-center gap-2 rounded-full border border-input bg-card px-3.5 text-sm font-medium hover:bg-muted"
                    >
                      <bdi>{chip.label}</bdi>
                      <X aria-hidden className="size-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}

            {list.items.length ? (
              <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4">
                {list.items.map((product) => (
                  <li key={product.id}>
                    <ProductCard product={product} />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-lg border bg-card p-6">
                <p className="font-semibold">{t('noneWithFilters')}</p>
                <Button asChild variant="outline" className="mt-4">
                  <Link href={clearHref}>{t('filters.clearAll')}</Link>
                </Button>
              </div>
            )}

            {list.items.length ? (
              <div className="mt-4 flex flex-col items-center gap-3">
                <p className="text-sm text-muted-foreground">
                  {t('showing', {
                    shown: list.items.length,
                    total: list.total,
                  })}
                </p>
                {list.hasMore ? (
                  <Button asChild variant="outline" className="min-w-60">
                    <Link
                      href={{
                        pathname,
                        query: toQuery(params, { page: params.page + 1 }),
                      }}
                      scroll={false}
                    >
                      {t('showMore')}
                    </Link>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}

function priceLabel(
  min: string | undefined,
  max: string | undefined,
  t: Awaited<ReturnType<typeof getTranslations<'catalog'>>>,
) {
  if (min && max) return t('chips.priceBetween', { min, max });
  if (min) return t('chips.priceFrom', { min });
  return t('chips.priceTo', { max: max ?? '' });
}

/** Same height as a header + 8 cards, so the page doesn't jump while results load. */
export function CatalogFallback() {
  return (
    <div aria-hidden className="flex animate-pulse flex-col gap-6 py-6 lg:py-8">
      <div className="h-9 w-1/3 rounded-md bg-muted" />
      <div className="h-5 w-24 rounded-md bg-muted" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="aspect-[4/5] rounded-lg bg-muted" />
        ))}
      </div>
    </div>
  );
}
