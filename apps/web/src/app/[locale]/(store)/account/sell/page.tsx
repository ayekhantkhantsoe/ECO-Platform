import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { SellerApplyForm } from '@/components/account/seller-apply-form';
import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { categoryOptions } from '@/lib/seller/categories';
import { getMyApplication } from '@/lib/seller/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('sell'), robots: { index: false } };
}

/** Apply to sell on ECO, and see where the application stands. */
export default async function SellPage() {
  const t = await getTranslations('account.sell');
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
        <SellContent />
      </Suspense>
    </div>
  );
}

async function SellContent() {
  await connection();
  const t = await getTranslations('account.sell');
  const locale = await getLocale();
  const application = await getMyApplication();

  if (application?.status === 'PENDING') {
    return (
      <FormMessage tone="info">
        {t('pending', { shop: application.shop.name })}
      </FormMessage>
    );
  }
  if (application?.status === 'APPROVED') {
    return (
      <div className="flex flex-col gap-4">
        <FormMessage tone="success">
          {t('approved', { shop: application.shop.name })}
        </FormMessage>
        <div>
          <Button asChild>
            <Link href="/account/shop">{t('manageProducts')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const categories = await categoryOptions(locale);
  return (
    <>
      <p className="max-w-prose text-muted-foreground">{t('intro')}</p>
      {application?.status === 'REJECTED' ? (
        <FormMessage tone="error">
          {t('rejected', { reason: application.rejectionReason ?? '' })}
        </FormMessage>
      ) : null}
      <SellerApplyForm categories={categories} previous={application} />
    </>
  );
}
