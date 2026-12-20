import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link, redirect } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { formatPrice } from '@/lib/localized';
import { cancelOrder, payTest } from '@/lib/orders/actions';
import { getOrder } from '@/lib/orders/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('pay'), robots: { index: false } };
}

/** S5 — Payment. Today a clearly labelled test payment; Stripe's payment form replaces it later. */
export default async function PayPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const t = await getTranslations('checkout.pay');
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 py-6 lg:py-8">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('title')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-56 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Pay params={params} />
      </Suspense>
    </div>
  );
}

async function Pay({ params }: { params: Promise<{ orderId: string }> }) {
  await connection();
  const t = await getTranslations('checkout.pay');
  const locale = await getLocale();
  const { orderId } = await params;

  let order;
  try {
    order = await getOrder(orderId);
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }

  // Nothing left to pay: show the order itself.
  if (order.paymentStatus !== 'REQUIRES_PAYMENT') {
    redirect({ href: `/account/orders/${order.id}`, locale });
  }

  const total = formatPrice(
    { amountMinor: order.totalMinor, currency: order.currency },
    locale,
  );

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-6">
      <p className="text-muted-foreground">
        {t('order', { number: order.number })}
      </p>
      <p className="text-3xl font-semibold">{total}</p>
      <FormMessage tone="info">{t('testNote')}</FormMessage>
      <form action={payTest} className="flex flex-col gap-3">
        <input type="hidden" name="id" value={order.id} />
        <input type="hidden" name="locale" value={locale} />
        <Button type="submit">{t('pay', { total })}</Button>
      </form>
      <form action={cancelOrder}>
        <input type="hidden" name="id" value={order.id} />
        <input type="hidden" name="locale" value={locale} />
        <Button type="submit" variant="ghost" size="compact">
          {t('cancel')}
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        {t('holdNote', { minutes: minutesLeft(order.expiresAt) })}
      </p>
      <Link
        href={`/account/orders/${order.id}`}
        className="text-sm underline underline-offset-4"
      >
        {t('later')}
      </Link>
    </div>
  );
}

/** Whole minutes until the order is cancelled (at least 1 while it is still open). */
function minutesLeft(expiresAt: string | null): number {
  if (!expiresAt) return 1;
  return Math.max(
    1,
    Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 60_000),
  );
}
