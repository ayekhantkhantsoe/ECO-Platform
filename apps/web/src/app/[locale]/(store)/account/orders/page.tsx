import type { FulfillmentStatus } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { formatDate, formatPrice } from '@/lib/localized';
import { getMyOrders } from '@/lib/orders/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('orders'), robots: { index: false } };
}

/** The customer's orders, newest first. */
export default async function OrdersPage() {
  const t = await getTranslations('orders');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('title')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-56 animate-pulse rounded-xl bg-muted" />
        }
      >
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const t = await getTranslations('orders');
  const locale = await getLocale();
  const orders = await getMyOrders();

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border bg-card p-6">
        <p className="font-semibold">{t('emptyTitle')}</p>
        <Button asChild>
          <Link href="/shop">{t('shopNow')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-4">
      {orders.map((o) => {
        const states = new Set<FulfillmentStatus>(o.fulfillment);
        const [only] = [...states];
        return (
          <li key={o.id}>
            <Link
              href={`/account/orders/${o.id}`}
              className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border bg-card p-4 hover:bg-muted"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {t('number', { number: o.number })}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatDate(o.createdAt, locale)} ·{' '}
                  {t('itemCount', { count: o.itemCount })}
                </p>
              </div>
              <div className="text-sm">
                <p>
                  <span className="text-muted-foreground">
                    {t('payment')}:{' '}
                  </span>
                  {t(`paymentStatuses.${o.paymentStatus}`)}
                </p>
                {o.paymentStatus === 'SUCCEEDED' ? (
                  <p>
                    <span className="text-muted-foreground">
                      {t('fulfillment')}:{' '}
                    </span>
                    {states.size === 1 && only
                      ? t(`fulfillmentStatuses.${only}`)
                      : t('inProgress')}
                  </p>
                ) : null}
              </div>
              <p className="font-semibold">
                {formatPrice(
                  { amountMinor: o.totalMinor, currency: o.currency },
                  locale,
                )}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
