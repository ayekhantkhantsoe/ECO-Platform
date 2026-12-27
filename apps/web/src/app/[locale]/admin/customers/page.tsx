import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { Button } from '@/components/ui/button';
import { getAdminCustomers } from '@/lib/admin/reports';
import { param } from '@/lib/auth/paths';
import { formatDate, formatPrice } from '@/lib/localized';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminCustomers'), robots: { index: false } };
}

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const t = await getTranslations('pages');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">
        {t('adminCustomers')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Search = Promise<{ q?: string | string[] }>;

async function List({ searchParams }: { searchParams: Search }) {
  await connection();
  const t = await getTranslations('admin.customers');
  const locale = await getLocale();
  const q = param((await searchParams).q) ?? '';
  const customers = await getAdminCustomers(q);
  return (
    <>
      <form className="flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={q}
          aria-label={t('search')}
          placeholder={t('search')}
          className="h-10 min-w-56 flex-1 rounded-md border border-input bg-card px-3 text-sm"
        />
        <Button type="submit" size="compact">
          {t('apply')}
        </Button>
      </form>
      {customers.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {customers.map((c) => (
            <li key={c.id} className="rounded-xl border bg-card p-4 text-sm">
              <p className="font-semibold">
                {c.fullName ?? c.email ?? c.phone} · {t(`roles.${c.role}`)}
              </p>
              <p className="text-muted-foreground" dir="ltr">
                {[c.email, c.phone].filter(Boolean).join(' · ')}
              </p>
              <p>
                {t('summary', {
                  count: c.paidOrders,
                  total: formatPrice(
                    { amountMinor: c.paidTotalMinor, currency: 'AED' },
                    locale,
                  ),
                  date: formatDate(c.joinedAt, locale),
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
