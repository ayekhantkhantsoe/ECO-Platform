import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { OrderBody } from '@/components/orders/order-body';
import { Link } from '@/i18n/navigation';
import { getAdminOrder } from '@/lib/admin/orders';
import { ApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/localized';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminOrder'), robots: { index: false } };
}

/** Staff: one order as the customer sees it, plus who bought. Read only for now. */
export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const t = await getTranslations('admin.orders');
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/orders"
        className="text-sm font-semibold text-primary hover:underline"
      >
        {t('back')}
      </Link>
      <Suspense
        fallback={
          <div aria-hidden className="h-96 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Order params={params} />
      </Suspense>
    </div>
  );
}

async function Order({ params }: { params: Promise<{ orderId: string }> }) {
  await connection();
  const t = await getTranslations('admin.orders');
  const to = await getTranslations('orders');
  const locale = await getLocale();
  const { orderId } = await params;

  let order;
  try {
    order = await getAdminOrder(orderId);
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }

  return (
    <>
      <h1 className="text-[28px] leading-9 font-semibold">
        {to('number', { number: order.number })}
      </h1>

      <div className="flex flex-col gap-1 rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">
          {to('placedOn', { date: formatDate(order.createdAt, locale) })}
        </p>
        <p>
          <span className="text-muted-foreground">{to('payment')}: </span>
          <strong>{to(`paymentStatuses.${order.paymentStatus}`)}</strong>
          {order.paidAt ? (
            <span className="text-sm text-muted-foreground">
              {' · '}
              {t('paidOn', { date: formatDate(order.paidAt, locale) })}
            </span>
          ) : null}
        </p>
      </div>

      <section className="flex flex-col gap-1 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{t('customer')}</h2>
        <p>
          <bdi>{order.customer.fullName ?? t('noName')}</bdi>
        </p>
        <p className="text-sm text-muted-foreground">
          <bdi>{order.customer.email ?? t('noEmail')}</bdi>
          {order.customer.phone ? (
            <>
              {' · '}
              <bdi dir="ltr">{order.customer.phone}</bdi>
            </>
          ) : null}
        </p>
      </section>

      <OrderBody order={order} />
    </>
  );
}
