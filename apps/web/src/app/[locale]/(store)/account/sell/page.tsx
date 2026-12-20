import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import {
  SellerApplyForm,
  type CategoryOption,
} from '@/components/account/seller-apply-form';
import { FormMessage } from '@/components/auth/fields';
import { getCategories } from '@/lib/catalog-api';
import { pick } from '@/lib/localized';
import { getMyApplication } from '@/lib/seller/data';
import type { CategoryNode } from '@eco/shared';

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
      <FormMessage tone="success">
        {t('approved', { shop: application.shop.name })}
      </FormMessage>
    );
  }

  const categories = flatten(await getCategories(), locale);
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

/** "Fashion › Trousers": every category is selectable, parents first. */
function flatten(
  nodes: CategoryNode[],
  locale: string,
  trail: string[] = [],
): CategoryOption[] {
  return nodes.flatMap((node) => {
    const path = [...trail, pick(node.name, locale).value];
    return [
      { id: node.id, label: path.join(' › ') },
      ...flatten(node.children, locale, path),
    ];
  });
}
