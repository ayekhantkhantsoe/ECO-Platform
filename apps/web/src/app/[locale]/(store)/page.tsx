import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import {
  CategoryFallback,
  CategoryTiles,
  HeroMosaic,
  HeroMosaicFallback,
  NewArrivals,
  RailFallback,
} from '@/components/home/home-sections';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/** S1 Home: hero, categories, newest products. Service strips arrive with their features. */
export default async function HomePage() {
  const t = await getTranslations('home');
  const pages = await getTranslations('pages');

  return (
    <div className="flex flex-col gap-12 py-6 lg:gap-16 lg:py-10">
      <section className="grid gap-8 rounded-2xl bg-accent p-6 sm:p-10 lg:grid-cols-[5fr_7fr] lg:items-center lg:gap-12 lg:p-14">
        <div className="flex flex-col items-start gap-5">
          <h1 className="text-[32px] leading-10 font-semibold text-foreground lg:text-[48px] lg:leading-[56px]">
            {pages('home')}
          </h1>
          <p className="max-w-md text-lg text-muted-foreground">
            {t('hero.subtitle')}
          </p>
          <Button asChild>
            <Link href={{ pathname: '/shop', query: { sort: 'newest' } }}>
              {t('hero.cta')}
            </Link>
          </Button>
        </div>
        <Suspense fallback={<HeroMosaicFallback />}>
          <HeroMosaic />
        </Suspense>
      </section>

      <Suspense fallback={<CategoryFallback />}>
        <CategoryTiles />
      </Suspense>

      <Suspense fallback={<RailFallback />}>
        <NewArrivals />
      </Suspense>
    </div>
  );
}
