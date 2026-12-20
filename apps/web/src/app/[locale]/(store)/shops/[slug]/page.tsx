import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import {
  CatalogFallback,
  CatalogResults,
} from '@/components/catalog/catalog-results';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('sellerShop') };
}

/**
 * A seller's shop on the marketplace (D01a): the shop's products with the usual search,
 * filters and sort. Unknown shops and shops that aren't open (pending, suspended,
 * closed) → 404.
 */
export default function SellerShopPage({
  params,
  searchParams,
}: PageProps<'/[locale]/shops/[slug]'>) {
  return (
    <Suspense fallback={<CatalogFallback />}>
      <ShopResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ShopResults({
  params,
  searchParams,
}: Pick<PageProps<'/[locale]/shops/[slug]'>, 'params' | 'searchParams'>) {
  const { slug } = await params;
  return (
    <CatalogResults
      pathname={`/shops/${slug}`}
      searchParams={searchParams}
      shop={slug}
    />
  );
}
