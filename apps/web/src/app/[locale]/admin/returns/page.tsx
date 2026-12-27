import { RETURN_STATUSES } from '@eco/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ReturnCard } from '@/components/returns/return-card';
import { Link } from '@/i18n/navigation';
import { param } from '@/lib/auth/paths';
import { cn } from '@/lib/utils';
import { getAdminReturns } from '@/lib/returns/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminReturns'), robots: { index: false } };
}

/** Staff: every return, with a status filter. Disputed ones need a decision. */
export default async function AdminReturnsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  const t = await getTranslations('returns');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">{t('adminTitle')}</h1>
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

async function List({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  await connection();
  const t = await getTranslations('returns');
  const raw = param((await searchParams).status);
  const status = (RETURN_STATUSES as readonly string[]).includes(raw ?? '')
    ? raw
    : undefined;
  const returns = await getAdminReturns(status);

  const chip = (active: boolean) =>
    cn(
      'rounded-full border px-3 py-1 text-sm',
      active && 'bg-primary text-primary-foreground',
    );
  return (
    <>
      <nav aria-label={t('filter')} className="flex flex-wrap gap-2">
        <Link href="/admin/returns" className={chip(!status)}>
          {t('all')}
        </Link>
        {RETURN_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/returns?status=${s}`}
            className={chip(status === s)}
          >
            {t(`statuses.${s}`)}
          </Link>
        ))}
      </nav>
      {returns.length === 0 ? (
        <p className="text-muted-foreground">{t('adminEmpty')}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {returns.map((r) => (
            <li key={r.id} className="flex flex-col gap-2">
              <ReturnCard value={r} view="staff" />
              <Link
                href={`/admin/returns/${r.id}`}
                className="text-sm font-semibold text-primary hover:underline"
              >
                {r.status === 'DISPUTED' ? t('decide') : t('open')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
