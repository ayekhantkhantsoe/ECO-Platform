import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getAdminShops } from '@/lib/admin/moderation';
import { reactivateShop, suspendShop } from '@/lib/admin/moderation-actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminShops'), robots: { index: false } };
}

/** Staff: every shop, with suspend and reactivate. */
export default async function AdminShopsPage() {
  const t = await getTranslations('admin.shops');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">{t('title')}</h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Shops />
      </Suspense>
    </div>
  );
}

async function Shops() {
  await connection();
  const t = await getTranslations('admin.shops');
  const shops = await getAdminShops();

  if (shops.length === 0) {
    return <p className="text-muted-foreground">{t('empty')}</p>;
  }

  return (
    <ul className="flex flex-col gap-4">
      {shops.map((s) => (
        <li
          key={s.id}
          className="flex flex-col gap-3 rounded-xl border bg-card p-4"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{s.name}</p>
              <p className="text-sm text-muted-foreground">
                {t(`statuses.${s.status}`)} ·{' '}
                {t('productCount', { count: s.productCount })} ·{' '}
                {s.owner?.email ?? t('noOwner')}
              </p>
            </div>
            {s.status === 'ACTIVE' ? (
              <Button asChild variant="ghost" size="compact">
                <Link href={`/shops/${s.slug}`}>{t('view')}</Link>
              </Button>
            ) : null}
          </div>

          {s.status === 'SUSPENDED' ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex-1 text-sm text-destructive">
                {t('suspendedBecause', { reason: s.suspendedReason ?? '' })}
              </p>
              <form action={reactivateShop}>
                <input type="hidden" name="id" value={s.id} />
                <Button type="submit" variant="outline" size="compact">
                  {t('reactivate')}
                </Button>
              </form>
            </div>
          ) : null}

          {s.status === 'ACTIVE' ? (
            <form action={suspendShop} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={s.id} />
              <input
                name="reason"
                required
                minLength={3}
                maxLength={500}
                placeholder={t('reasonPlaceholder')}
                aria-label={t('reason')}
                className="h-10 min-w-48 flex-1 rounded-md border border-input bg-card px-3 text-sm"
              />
              <Button type="submit" variant="outline" size="compact">
                {t('suspend')}
              </Button>
            </form>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
