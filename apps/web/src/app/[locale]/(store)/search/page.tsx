import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import {
  CatalogFallback,
  CatalogResults,
} from '@/components/catalog/catalog-results';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  // Search result pages are not worth indexing.
  return { title: t('search'), robots: { index: false } };
}

/** /search?q=… — C1 results, C3 when nothing matches. */
export default function SearchPage({
  searchParams,
}: PageProps<'/[locale]/search'>) {
  return (
    <Suspense fallback={<CatalogFallback />}>
      <CatalogResults pathname="/search" searchParams={searchParams} />
    </Suspense>
  );
}
