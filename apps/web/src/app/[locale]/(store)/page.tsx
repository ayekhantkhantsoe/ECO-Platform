import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import {
  CategoryTiles,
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
      <section className="flex flex-col gap-5 rounded-2xl bg-accent px-6 py-12 lg:px-12 lg:py-20">
        <h1 className="max-w-2xl text-[32px] leading-10 font-semibold lg:text-[48px] lg:leading-[56px]">
          {pages('home')}
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          {t('hero.subtitle')}
        </p>
        <div>
          <Button asChild>
            <Link href={{ pathname: '/shop', query: { sort: 'newest' } }}>
              {t('hero.cta')}
            </Link>
          </Button>
        </div>
      </section>

      <Suspense fallback={null}>
        <CategoryTiles />
      </Suspense>

      <Suspense fallback={<RailFallback />}>
        <NewArrivals />
      </Suspense>
    </div>
  );
}
