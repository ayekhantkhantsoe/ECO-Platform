import type { ManagedImage } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ProductImageManager } from '@/components/account/product-image-manager';
import { ProductForm } from '@/components/account/product-form';
import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { apiAsUser } from '@/lib/api-server';
import { categoryOptions } from '@/lib/seller/categories';
import { getMyProduct } from '@/lib/seller/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('editProduct'), robots: { index: false } };
}

/** Edit one of the seller's products. */
export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const t = await getTranslations('account.shop');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('editProduct')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-96 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Edit params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Edit({
  params,
  searchParams,
}: {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  await connection();
  const t = await getTranslations('account.shop');
  const { productId } = await params;
  const { created } = await searchParams;

  let product;
  try {
    product = await getMyProduct(productId);
  } catch (error) {
    if (error instanceof ApiError && [400, 403, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }
  const images = await apiAsUser<ManagedImage[]>(
    `/products/${productId}/images`,
  );
  const categories = await categoryOptions(await getLocale());

  return (
    <>
      {product.hiddenReason !== null ? (
        <FormMessage tone="error">
          {t('hiddenByStaff', { reason: product.hiddenReason })}
        </FormMessage>
      ) : null}
      {created ? (
        <FormMessage tone="success">{t('created')}</FormMessage>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {product.status === 'ACTIVE' && product.hiddenReason === null ? (
          <Button asChild variant="ghost" size="compact">
            <Link href={`/product/${product.slug}`}>{t('view')}</Link>
          </Button>
        ) : null}
        <Button asChild variant="ghost" size="compact">
          <Link href="/account/shop">{t('backToList')}</Link>
        </Button>
      </div>
      <ProductForm
        // New variants get their ids when the saved product is re-read, so the form restarts.
        key={product.variants.map((v) => v.id).join(',')}
        categories={categories}
        product={product}
      />
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">{t('photosSection')}</h2>
        <ProductImageManager productId={product.id} initial={images} />
      </section>
    </>
  );
}
