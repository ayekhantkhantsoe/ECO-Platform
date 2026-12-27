import { money, type PayoutsView } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { apiAsUser } from '@/lib/api-server';
import { param } from '@/lib/auth/paths';
import { formatDate, formatPrice } from '@/lib/localized';
import { startPayoutSetup } from '@/lib/seller/payout-actions';

type Search = Promise<{ error?: string | string[] }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('payouts');
  return { title: t('title'), robots: { index: false } };
}

/** Seller: the payout account and what has been paid (M1, M5). */
export default async function PayoutsPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const t = await getTranslations('payouts');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
          {t('title')}
        </h1>
        <Button asChild variant="outline">
          <Link href="/account/shop">{t('backToShop')}</Link>
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t('how')}</p>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Overview searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Overview({ searchParams }: { searchParams: Search }) {
  await connection();
  const t = await getTranslations('payouts');
  const locale = await getLocale();
  const query = await searchParams;

  let view: PayoutsView;
  try {
    view = await apiAsUser<PayoutsView>('/seller/shop/payouts');
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return <FormMessage tone="info">{t('noShop')}</FormMessage>;
    }
    throw error;
  }

  const price = (minor: number) => formatPrice(money(minor, 'AED'), locale);
  return (
    <>
      {param(query.error) === '1' ? (
        <FormMessage tone="error">{t('failed')}</FormMessage>
      ) : null}
      {view.payoutsEnabled ? (
        <FormMessage tone="success">{t('ready')}</FormMessage>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <FormMessage tone="info">
            {view.connected ? t('unfinished') : t('notStarted')}
          </FormMessage>
          <form action={startPayoutSetup}>
            <input type="hidden" name="locale" value={locale} />
            <Button type="submit">
              {view.connected ? t('continue') : t('start')}
            </Button>
          </form>
        </div>
      )}
      <dl className="grid max-w-md grid-cols-2 gap-4">
        <div className="rounded-xl border p-4">
          <dt className="text-sm text-muted-foreground">{t('pending')}</dt>
          <dd className="text-xl font-semibold">{price(view.pendingMinor)}</dd>
        </div>
        <div className="rounded-xl border p-4">
          <dt className="text-sm text-muted-foreground">{t('paid')}</dt>
          <dd className="text-xl font-semibold">{price(view.paidMinor)}</dd>
        </div>
      </dl>
      {view.payouts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border">
          {view.payouts.map((p) => (
            <li
              key={p.shopOrderId}
              className="flex flex-wrap justify-between gap-2 p-4 text-sm"
            >
              <span dir="ltr">{p.orderNumber}</span>
              <span>{formatDate(p.paidOutAt, locale)}</span>
              <span className="font-semibold">{price(p.amountMinor)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
