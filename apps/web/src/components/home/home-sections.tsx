import type { ProductCard as Card } from '@eco/shared';
import { getLocale, getTranslations } from 'next-intl/server';

import { ProductCard } from '@/components/catalog/product-card';
import { ProductImage } from '@/components/product/product-image';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getCategories, getProducts } from '@/lib/catalog-api';
import { pick, pickText } from '@/lib/localized';

import { getNewest } from './home-data';

/** How many cards the "A few good finds" rail shows (spec S1: four to eight). */
const RAIL_SIZE = 8;

/**
 * Hero picture: up to three of the newest product photos in a tall-plus-two mosaic
 * (stands in for the spec's still-life until we have editorial photography).
 * No photos or a failed load → nothing, and the hero is just its text.
 */
export async function HeroMosaic() {
  const locale = await getLocale();

  let picks: Card[];
  try {
    const list = await getNewest();
    picks = list.items.filter((p) => p.image).slice(0, 3);
  } catch {
    return null;
  }
  if (!picks.length) return null;

  return (
    <ul className="grid h-72 grid-cols-2 grid-rows-2 gap-3 sm:h-96 lg:h-[26rem]">
      {picks.map((product, index) => {
        const tall = index === 0 || picks.length === 2;
        const name = pickText(product.name, locale);
        return (
          <li
            key={product.id}
            className={tall ? 'row-span-2' : undefined}
            style={picks.length === 1 ? { gridColumn: 'span 2' } : undefined}
          >
            <Link
              href={`/product/${product.slug}`}
              aria-label={name}
              className="group block h-full overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <div className="h-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                <ProductImage
                  image={product.image}
                  name=""
                  className="h-full w-full"
                  sizes="(min-width: 1024px) 28vw, 46vw"
                  priority={index === 0}
                />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Placeholder box while the hero picture loads. */
export function HeroMosaicFallback() {
  return (
    <div
      aria-hidden
      className="h-72 animate-pulse rounded-lg bg-background/60 sm:h-96 lg:h-[26rem]"
    />
  );
}

/**
 * S1 step 4: top-level categories, each on a photo of one of its products, with the name
 * always visible. A failure hides the block; a category without a photo shows a plain tile.
 */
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

  const covers = await Promise.all(
    categories.map(async (category) => {
      try {
        const list = await getProducts({
          category: category.slug,
          size: [],
          color: [],
          brand: [],
          inStock: true,
          sort: 'newest',
          page: 1,
        });
        return list.items.find((p) => p.image)?.image ?? null;
      } catch {
        return null;
      }
    }),
  );

  return (
    <section aria-labelledby="home-categories" className="flex flex-col gap-4">
      <h2 id="home-categories" className="text-2xl font-semibold">
        {t('title')}
      </h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {categories.map((category, index) => {
          const name = pick(category.name, locale);
          const cover = covers[index] ?? null;
          return (
            <li key={category.id}>
              <Link
                href={`/category/${category.slug}`}
                lang={name.fallback ? name.lang : undefined}
                className="group relative flex aspect-[4/3] items-end overflow-hidden rounded-lg bg-accent p-4 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {cover ? (
                  <>
                    <div className="absolute inset-0 transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                      <ProductImage
                        image={cover}
                        name=""
                        className="h-full w-full rounded-none"
                        sizes="(min-width: 1024px) 20vw, (min-width: 768px) 30vw, 46vw"
                      />
                    </div>
                    <div
                      aria-hidden
                      className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent"
                    />
                    <span className="relative text-white">{name.value}</span>
                  </>
                ) : (
                  <span className="text-accent-foreground">{name.value}</span>
                )}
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
    const list = await getNewest();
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

/** Reserves the category block while it loads. */
export function CategoryFallback() {
  return (
    <div aria-hidden className="flex animate-pulse flex-col gap-4">
      <div className="h-8 w-56 rounded-md bg-muted" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="aspect-[4/3] rounded-lg bg-muted" />
        ))}
      </div>
    </div>
  );
}
