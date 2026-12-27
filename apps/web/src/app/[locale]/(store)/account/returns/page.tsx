import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ReturnCard } from '@/components/returns/return-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getMyReturns } from '@/lib/returns/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('returns'), robots: { index: false } };
}

/** Customer: my return requests. */
export default async function ReturnsPage() {
  const t = await getTranslations('returns');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('title')}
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
  const t = await getTranslations('returns');
  const returns = await getMyReturns();
  if (returns.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted-foreground">{t('empty')}</p>
        <Button asChild variant="outline">
          <Link href="/account/orders">{t('toOrders')}</Link>
        </Button>
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-4">
      {returns.map((r) => (
        <li key={r.id} className="flex flex-col gap-2">
          <ReturnCard value={r} />
          <Link
            href={`/account/returns/${r.id}`}
            className="text-sm font-semibold text-primary hover:underline"
          >
            {t('open')}
          </Link>
        </li>
      ))}
    </ul>
  );
}
