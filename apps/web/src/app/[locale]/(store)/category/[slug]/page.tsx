import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import {
  CatalogFallback,
  CatalogResults,
} from '@/components/catalog/catalog-results';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('category') };
}

/** A category and everything below it (Fashion includes Shirts). Unknown slugs → 404. */
export default function CategoryPage({
  params,
  searchParams,
}: PageProps<'/[locale]/category/[slug]'>) {
  return (
    <Suspense fallback={<CatalogFallback />}>
      <CategoryResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CategoryResults({
  params,
  searchParams,
}: Pick<PageProps<'/[locale]/category/[slug]'>, 'params' | 'searchParams'>) {
  const { slug } = await params;
  return (
    <CatalogResults
      pathname={`/category/${slug}`}
      searchParams={searchParams}
      category={slug}
    />
  );
}
