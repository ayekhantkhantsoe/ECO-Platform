import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { ReturnCard } from '@/components/returns/return-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { getShopReturns } from '@/lib/returns/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('returns'), robots: { index: false } };
}

/** Seller: return requests for my shop. */
export default async function ShopReturnsPage() {
  const t = await getTranslations('returns');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
          {t('shopTitle')}
        </h1>
        <Button asChild variant="outline">
          <Link href="/account/shop">{t('backToShop')}</Link>
        </Button>
      </div>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const t = await getTranslations('returns');
  let returns;
  try {
    returns = await getShopReturns();
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return <FormMessage tone="info">{t('noShop')}</FormMessage>;
    }
    throw error;
  }
  if (returns.length === 0) {
    return <p className="text-muted-foreground">{t('shopEmpty')}</p>;
  }
  return (
    <ul className="flex flex-col gap-4">
      {returns.map((r) => (
        <li key={r.id} className="flex flex-col gap-2">
          <ReturnCard value={r} view="seller" />
          <Link
            href={`/account/shop/returns/${r.id}`}
            className="text-sm font-semibold text-primary hover:underline"
          >
            {r.status === 'REQUESTED' || r.status === 'APPROVED'
              ? t('respond')
              : t('open')}
          </Link>
        </li>
      ))}
    </ul>
  );
}
