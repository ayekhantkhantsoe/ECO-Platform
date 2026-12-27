import { UNPAID_ORDER_TTL_MINUTES } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { OrderBody } from '@/components/orders/order-body';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { param } from '@/lib/auth/paths';
import { formatDate } from '@/lib/localized';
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

  return (
    <>
      {justPaid && order.paymentStatus === 'SUCCEEDED' ? (
        <FormMessage tone="success">{t('paidBanner')}</FormMessage>
      ) : null}
      {justPaid && order.paymentStatus === 'REQUIRES_PAYMENT' ? (
        <FormMessage tone="info">{t('confirmingBanner')}</FormMessage>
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
          <p className="text-sm text-muted-foreground">
            {t('payWithin', {
              minutes: minutesLeft(order.expiresAt),
            })}
          </p>
        ) : null}
        {order.paymentStatus === 'CANCELED' ? (
          <p className="text-sm text-muted-foreground">
            {t('cancelledNote', { minutes: UNPAID_ORDER_TTL_MINUTES })}
          </p>
        ) : null}
        {order.paymentStatus === 'REQUIRES_PAYMENT' ? (
          <div className="pt-2">
            <Button asChild size="compact">
              <Link href={`/checkout/pay/${order.id}`}>{t('payNow')}</Link>
            </Button>
          </div>
        ) : null}
      </div>

      <OrderBody order={order} canReturn />
    </>
  );
}

/** Whole minutes until an unpaid order is cancelled (at least 1 while it is still open). */
function minutesLeft(expiresAt: string | null): number {
  if (!expiresAt) return 1;
  return Math.max(
    1,
    Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 60_000),
  );
}
