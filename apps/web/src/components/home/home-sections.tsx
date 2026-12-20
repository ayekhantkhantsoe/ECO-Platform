import { getLocale, getTranslations } from 'next-intl/server';

import { ProductCard } from '@/components/catalog/product-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getCategories, getProducts } from '@/lib/catalog-api';
import { pick } from '@/lib/localized';

/** How many cards the "A few good finds" rail shows (spec S1: four to eight). */
const RAIL_SIZE = 8;

/** S1 step 4: top-level categories with their names always visible. A failure hides the block. */
export async function CategoryTiles() {
  const t = await getTranslations('home.categories');
  const locale = await getLocale();

  let categories;
  try {
    categories = await getCategories();
  } catch {
    return null;
  }
  if (!categories.length) return null;

  return (
    <section aria-labelledby="home-categories" className="flex flex-col gap-4">
      <h2 id="home-categories" className="text-2xl font-semibold">
        {t('title')}
      </h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {categories.map((category) => {
          const name = pick(category.name, locale);
          return (
            <li key={category.id}>
              <Link
                href={`/category/${category.slug}`}
                lang={name.fallback ? name.lang : undefined}
                className="flex h-24 items-end rounded-lg border bg-card p-4 font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {name.value}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * S1 step 5: newest in-stock products. An empty feed hides the rail (the category links
 * above stand in); a failed load shows only this rail's error, never a blank page.
 */
export async function NewArrivals() {
  const t = await getTranslations('home.rail');

  let items;
  try {
    const list = await getProducts({
      size: [],
      color: [],
      brand: [],
      inStock: true,
      sort: 'newest',
      page: 1,
    });
    items = list.items.slice(0, RAIL_SIZE);
  } catch {
    return (
      <section aria-labelledby="home-rail" className="flex flex-col gap-4">
        <h2 id="home-rail" className="text-2xl font-semibold">
          {t('title')}
        </h2>
        <div role="alert" className="rounded-lg border bg-card p-6">
          <p className="font-semibold">{t('loadError')}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href="/">{t('retry')}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/shop">{t('browse')}</Link>
            </Button>
          </div>
        </div>
      </section>
    );
  }
  if (!items.length) return null;

  return (
    <section aria-labelledby="home-rail" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="home-rail" className="text-2xl font-semibold">
          {t('title')}
        </h2>
        <Link
          href={{ pathname: '/shop', query: { sort: 'newest' } }}
          className="text-sm font-semibold text-primary hover:underline"
        >
          {t('viewAll')}
        </Link>
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4">
        {items.map((product) => (
          <li key={product.id}>
            <ProductCard product={product} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Reserves the rail's space while it loads, so the page doesn't jump. */
export function RailFallback() {
  return (
    <div aria-hidden className="flex animate-pulse flex-col gap-4">
      <div className="h-8 w-48 rounded-md bg-muted" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="aspect-[4/5] rounded-lg bg-muted" />
        ))}
      </div>
    </div>
  );
}
