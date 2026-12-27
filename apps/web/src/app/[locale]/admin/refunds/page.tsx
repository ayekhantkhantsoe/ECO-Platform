import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { Link } from '@/i18n/navigation';
import { getAdminRefunds } from '@/lib/admin/reports';
import { formatDate, formatPrice } from '@/lib/localized';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminRefunds'), robots: { index: false } };
}

export default async function AdminRefundsPage() {
  const t = await getTranslations('pages');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">
        {t('adminRefunds')}
      </h1>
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
  const t = await getTranslations('admin.refunds');
  const locale = await getLocale();
  const refunds = await getAdminRefunds();
  if (refunds.length === 0) {
    return <p className="text-muted-foreground">{t('empty')}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {refunds.map((r) => (
        <li
          key={`${r.kind}-${r.reference}-${r.shopName}`}
          className="flex flex-wrap justify-between gap-2 rounded-xl border bg-card p-4 text-sm"
        >
          <div>
            <p className="font-semibold">
              {t(`kinds.${r.kind}`)} · {r.reference}
            </p>
            <p className="text-muted-foreground">
              <Link
                href={`/admin/orders/${r.orderId}`}
                className="text-primary hover:underline"
              >
                {r.orderNumber}
              </Link>{' '}
              · {r.shopName} · {formatDate(r.at, locale)}
            </p>
          </div>
          <div className="text-end">
            <p className="font-semibold">
              {formatPrice(
                { amountMinor: r.amountMinor, currency: r.currency },
                locale,
              )}
            </p>
            <p className="text-muted-foreground">
              {r.toCard ? t('toCard') : t('testPayment')}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
