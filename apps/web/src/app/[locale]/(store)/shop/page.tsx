import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import {
  CatalogFallback,
  CatalogResults,
} from '@/components/catalog/catalog-results';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('shop') };
}

/** All products, with filters (C1/C2). Filters live in the URL, so the list streams in. */
export default function ShopPage({
  searchParams,
}: PageProps<'/[locale]/shop'>) {
  return (
    <Suspense fallback={<CatalogFallback />}>
      <CatalogResults pathname="/shop" searchParams={searchParams} />
    </Suspense>
  );
}
