import { PAYMENT_STATUSES, type AdminOrderRow } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Link } from '@/i18n/navigation';
import { getAdminOrders } from '@/lib/admin/orders';
import { param } from '@/lib/auth/paths';
import { formatDate, formatPrice } from '@/lib/localized';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminOrders'), robots: { index: false } };
}

/** Staff: every order, with search by number or customer and a payment filter. */
export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const t = await getTranslations('admin.orders');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">{t('title')}</h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Orders searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Orders({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const t = await getTranslations('admin.orders');
  const to = await getTranslations('orders');
  const locale = await getLocale();

  const raw = await searchParams;
  const q = param(raw.q)?.trim() || undefined;
  const paymentParam = param(raw.payment);
  const payment = (PAYMENT_STATUSES as readonly string[]).includes(
    paymentParam ?? '',
  )
    ? paymentParam
    : undefined;
  const pageNumber = Number(param(raw.page));
  const page =
    Number.isInteger(pageNumber) && pageNumber > 1
      ? Math.min(pageNumber, 1000)
      : 1;

  const list = await getAdminOrders({ q, payment, page });
  const link = (target: number) => ({
    pathname: '/admin/orders' as const,
    query: {
      ...(q ? { q } : {}),
      ...(payment ? { payment } : {}),
      ...(target > 1 ? { page: String(target) } : {}),
    },
  });

  return (
    <>
      <form
        action={`/${locale}/admin/orders`}
        role="search"
        className="flex flex-wrap gap-2"
      >
        <input
          name="q"
          type="search"
          defaultValue={q}
          maxLength={100}
          placeholder={t('searchPlaceholder')}
          aria-label={t('search')}
          className="h-11 min-w-56 flex-1 rounded-md border border-input bg-card px-3 text-sm"
        />
        <Select
          name="payment"
          defaultValue={payment ?? ''}
          aria-label={t('paymentFilter')}
        >
          <option value="">{t('allPayments')}</option>
          {PAYMENT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {to(`paymentStatuses.${status}`)}
            </option>
          ))}
        </Select>
        <Button type="submit">{t('apply')}</Button>
      </form>

      <p role="status" className="text-sm text-muted-foreground">
        {t('count', { count: list.total })}
      </p>

      {list.items.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.items.map((o) => (
            <li key={o.id}>
              <OrderRow order={o} locale={locale} />
            </li>
          ))}
        </ul>
      )}

      {page > 1 || list.hasMore ? (
        <nav
          aria-label={t('pages')}
          className="flex items-center justify-between gap-3"
        >
          {page > 1 ? (
            <Button asChild variant="outline" size="compact">
              <Link href={link(page - 1)}>{t('previous')}</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">
            {t('page', { page })}
          </span>
          {list.hasMore ? (
            <Button asChild variant="outline" size="compact">
              <Link href={link(page + 1)}>{t('next')}</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}

async function OrderRow({
  order,
  locale,
}: {
  order: AdminOrderRow;
  locale: string;
}) {
  const t = await getTranslations('admin.orders');
  const to = await getTranslations('orders');
  return (
    <Link
      href={`/admin/orders/${order.id}`}
      className="flex flex-col gap-1 rounded-xl border bg-card p-4 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">{order.number}</span>
        <span className="font-semibold">
          {formatPrice(
            { amountMinor: order.totalMinor, currency: order.currency },
            locale,
          )}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        <bdi>
          {order.customer.fullName ?? order.customer.email ?? t('noEmail')}
        </bdi>
        {order.customer.fullName && order.customer.email ? (
          <>
            {' · '}
            <bdi>{order.customer.email}</bdi>
          </>
        ) : null}
        {' · '}
        {formatDate(order.createdAt, locale)}
      </p>
      <p className="text-sm">
        <strong>{to(`paymentStatuses.${order.paymentStatus}`)}</strong>
        {' · '}
        {t('shops', { count: order.shopCount })}
        {order.fulfillment.length
          ? ` · ${[...new Set(order.fulfillment)]
              .map((f) => to(`fulfillmentStatuses.${f}`))
              .join(', ')}`
          : ''}
      </p>
    </Link>
  );
}
