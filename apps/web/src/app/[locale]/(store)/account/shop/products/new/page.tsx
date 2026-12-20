import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ProductForm } from '@/components/account/product-form';
import { categoryOptions } from '@/lib/seller/categories';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('newProduct'), robots: { index: false } };
}

/** Add a product to the seller's shop. Photos come next, on the product's own page. */
export default async function NewProductPage() {
  const t = await getTranslations('account.shop');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('newProduct')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-96 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Form />
      </Suspense>
    </div>
  );
}

async function Form() {
  await connection();
  const categories = await categoryOptions(await getLocale());
  const t = await getTranslations('account.shop');
  return (
    <>
      <ProductForm categories={categories} product={null} />
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t('photosSection')}</h2>
        <p className="text-sm text-muted-foreground">{t('photosAfterSave')}</p>
      </section>
    </>
  );
}
