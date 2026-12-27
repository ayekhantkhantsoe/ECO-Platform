import { addressLines, NEXT_FULFILLMENT } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import {
  countryName,
  formatDate,
  formatPrice,
  optionText,
  pickText,
} from '@/lib/localized';
import { advanceShopOrder, cancelShopOrder } from '@/lib/orders/actions';
import { getSellerOrders } from '@/lib/orders/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('sellerOrders'), robots: { index: false } };
}

/** Seller: paid orders for my shop, with the next fulfilment step. */
export default async function SellerOrdersPage() {
  const t = await getTranslations('account.shop.orders');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
          {t('title')}
        </h1>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/account/shop/returns">{t('returns')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/account/shop">{t('backToShop')}</Link>
          </Button>
        </div>
      </div>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Orders />
      </Suspense>
    </div>
  );
}

async function Orders() {
  await connection();
  const t = await getTranslations('account.shop.orders');
  const o = await getTranslations('orders');
  const locale = await getLocale();

  let orders;
  try {
    orders = await getSellerOrders();
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return <FormMessage tone="info">{t('noShop')}</FormMessage>;
    }
    throw error;
  }

  if (orders.length === 0) {
    return <p className="text-muted-foreground">{t('empty')}</p>;
  }

  return (
    <ul className="flex flex-col gap-5">
      {orders.map((order) => {
        const next = NEXT_FULFILLMENT[order.fulfillmentStatus];
        return (
          <li
            key={order.id}
            className="flex flex-col gap-4 rounded-xl border bg-card p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">
                  {o('number', { number: order.orderNumber })}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {formatDate(order.createdAt, locale)} ·{' '}
                  {formatPrice(
                    { amountMinor: order.totalMinor, currency: order.currency },
                    locale,
                  )}
                </p>
              </div>
              <p className="rounded-full bg-muted px-3 py-1 text-sm font-semibold">
                {o(`fulfillmentStatuses.${order.fulfillmentStatus}`)}
              </p>
            </div>

            <ul className="flex flex-col gap-1 text-sm">
              {order.items.map((i) => (
                <li key={i.id}>
                  <span className="font-medium">
                    {pickText(i.name, locale)}
                  </span>{' '}
                  · {optionText(i.options)} × {i.quantity}
                </li>
              ))}
            </ul>

            <div className="text-sm">
              <p className="font-semibold">{t('shipTo')}</p>
              <address className="leading-relaxed not-italic">
                {order.address.recipient}
                {addressLines(order.address).map((line, index) => (
                  <span key={`${index}-${line}`} className="block">
                    <bdi>{line}</bdi>
                  </span>
                ))}
                <span className="block">
                  {countryName(order.address.countryCode, locale)}
                </span>
                <span className="block" dir="ltr">
                  {order.address.phone}
                </span>
              </address>
            </div>

            {order.fulfillmentStatus === 'CANCELED' ? (
              <p className="text-sm">
                {t('cancelled', { reason: order.cancelReason ?? '' })}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t('earnings', {
                  commission: formatPrice(
                    {
                      amountMinor: order.commissionMinor,
                      currency: order.currency,
                    },
                    locale,
                  ),
                  earnings: formatPrice(
                    {
                      amountMinor: order.earningsMinor,
                      currency: order.currency,
                    },
                    locale,
                  ),
                })}
              </p>
            )}

            {next ? (
              <form action={advanceShopOrder}>
                <input type="hidden" name="id" value={order.id} />
                <Button type="submit" size="compact">
                  {t(
                    `advance.${order.fulfillmentStatus as 'UNFULFILLED' | 'PACKING' | 'SHIPPED'}`,
                  )}
                </Button>
              </form>
            ) : null}

            {order.fulfillmentStatus === 'UNFULFILLED' ||
            order.fulfillmentStatus === 'PACKING' ? (
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold text-destructive">
                  {t('cancelTitle')}
                </summary>
                <form
                  action={cancelShopOrder}
                  className="mt-2 flex flex-col gap-2"
                >
                  <input type="hidden" name="id" value={order.id} />
                  <p className="text-muted-foreground">{t('cancelHelp')}</p>
                  <input
                    name="reason"
                    required
                    minLength={3}
                    maxLength={500}
                    aria-label={t('cancelReason')}
                    placeholder={t('cancelReason')}
                    className="h-10 rounded-md border border-input bg-card px-3"
                  />
                  <div>
                    <Button type="submit" variant="outline" size="compact">
                      {t('cancelSubmit')}
                    </Button>
                  </div>
                </form>
              </details>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
