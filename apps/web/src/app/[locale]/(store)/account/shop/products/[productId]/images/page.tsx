import type { ManagedImage } from '@eco/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ProductImageManager } from '@/components/account/product-image-manager';
import { ApiError } from '@/lib/api-client';
import { apiAsUser } from '@/lib/api-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('account.productImages');
  return { title: t('title'), robots: { index: false } };
}

/** Seller/staff: manage one product's photos. The API decides who may (owner, staff, admin). */
export default async function ProductImagesPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const t = await getTranslations('account.productImages');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('title')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-96 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Content params={params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: { params: Promise<{ productId: string }> }) {
  await connection();
  const { productId } = await params;
  let images: ManagedImage[];
  try {
    images = await apiAsUser<ManagedImage[]>(`/products/${productId}/images`);
  } catch (e) {
    if (e instanceof ApiError && [400, 403, 404].includes(e.status)) notFound();
    throw e;
  }
  return <ProductImageManager productId={productId} initial={images} />;
}
