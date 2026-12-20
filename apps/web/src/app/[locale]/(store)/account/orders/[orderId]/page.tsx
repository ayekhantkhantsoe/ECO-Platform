import { addressLines } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { ShopLines } from '@/components/checkout/order-summary';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { param } from '@/lib/auth/paths';
import { countryName, formatDate, formatPrice } from '@/lib/localized';
import { getOrder } from '@/lib/orders/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('order'), robots: { index: false } };
}

/** Order receipt: payment and fulfilment are separate tracks, never one "Complete" badge (spec S5). */
export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ paid?: string | string[] }>;
}) {
  const t = await getTranslations('orders');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('detailTitle')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-96 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Order params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Order({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ paid?: string | string[] }>;
}) {
  await connection();
  const t = await getTranslations('orders');
  const locale = await getLocale();
  const { orderId } = await params;
  const justPaid = param((await searchParams).paid) === '1';

  let order;
  try {
    order = await getOrder(orderId);
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }
  const money = (amountMinor: number) =>
    formatPrice({ amountMinor, currency: order.currency }, locale);

  return (
    <>
      {justPaid && order.paymentStatus === 'SUCCEEDED' ? (
        <FormMessage tone="success">{t('paidBanner')}</FormMessage>
      ) : null}

      <div className="flex flex-col gap-1 rounded-xl border bg-card p-4">
        <p className="text-lg font-semibold">
          {t('number', { number: order.number })}
        </p>
        <p className="text-sm text-muted-foreground">
          {t('placedOn', { date: formatDate(order.createdAt, locale) })}
        </p>
        <p>
          <span className="text-muted-foreground">{t('payment')}: </span>
          <strong>{t(`paymentStatuses.${order.paymentStatus}`)}</strong>
        </p>
        {order.paymentStatus === 'REQUIRES_PAYMENT' ? (
          <div className="pt-2">
            <Button asChild size="compact">
              <Link href={`/checkout/pay/${order.id}`}>{t('payNow')}</Link>
            </Button>
          </div>
        ) : null}
      </div>

      {order.shopOrders.map((s) => (
        <div key={s.id} className="flex flex-col gap-2">
          <p>
            <span className="text-muted-foreground">{t('fulfillment')}: </span>
            <strong>{t(`fulfillmentStatuses.${s.fulfillmentStatus}`)}</strong>
          </p>
          <ShopLines
            shopName={s.shop.name}
            lines={s.items.map((i) => ({ ...i, key: i.id }))}
            subtotalMinor={s.subtotalMinor}
            deliveryMinor={s.deliveryMinor}
            currency={order.currency}
            locale={locale}
          />
        </div>
      ))}

      <section className="flex flex-col gap-1 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{t('deliveryAddress')}</h2>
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
          <span className="block text-muted-foreground" dir="ltr">
            {order.address.phone}
          </span>
        </address>
      </section>

      <dl className="flex flex-col gap-1 rounded-xl border bg-card p-4">
        <div className="flex justify-between text-sm">
          <dt>{t('subtotal')}</dt>
          <dd>{money(order.subtotalMinor)}</dd>
        </div>
        <div className="flex justify-between text-sm">
          <dt>{t('delivery')}</dt>
          <dd>{money(order.deliveryMinor)}</dd>
        </div>
        <div className="flex justify-between border-t pt-2 text-lg font-semibold">
          <dt>{t('total')}</dt>
          <dd>{money(order.totalMinor)}</dd>
        </div>
        <p className="text-sm text-muted-foreground">
          {t('vat', { amount: money(order.vatMinor) })}
        </p>
      </dl>
    </>
  );
}
