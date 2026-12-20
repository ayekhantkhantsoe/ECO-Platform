import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { Button } from '@/components/ui/button';
import { pick } from '@/lib/localized';
import { approveApplication, rejectApplication } from '@/lib/seller/actions';
import { getPendingApplications } from '@/lib/seller/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminSellers'), robots: { index: false } };
}

/** Staff: seller applications waiting for a decision. */
export default async function AdminSellersPage() {
  const t = await getTranslations('admin.sellers');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">{t('title')}</h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Pending />
      </Suspense>
    </div>
  );
}

async function Pending() {
  await connection();
  const t = await getTranslations('admin.sellers');
  const locale = await getLocale();
  const applications = await getPendingApplications();

  if (applications.length === 0) {
    return <p className="text-muted-foreground">{t('empty')}</p>;
  }

  return (
    <ul className="flex flex-col gap-5">
      {applications.map((a) => (
        <li
          key={a.id}
          className="flex flex-col gap-4 rounded-xl border bg-card p-5"
        >
          <div>
            <h2 className="text-lg font-semibold">{a.shop.name}</h2>
            <p className="text-sm text-muted-foreground">
              {a.applicant.fullName ?? '—'} · {a.applicant.email ?? '—'} ·{' '}
              {a.phone}
            </p>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="font-semibold">{t('businessType')}</dt>
            <dd>{t(`businessTypes.${a.businessType}`)}</dd>
            <dt className="font-semibold">{t('license')}</dt>
            <dd>{a.licenseNumber ?? '—'}</dd>
            <dt className="font-semibold">{t('categories')}</dt>
            <dd>
              {a.categories.map((c) => pick(c.name, locale).value).join(', ')}
            </dd>
            <dt className="font-semibold">{t('samples')}</dt>
            <dd>
              <ul className="flex flex-col gap-1">
                {a.samples.map((s, i) => (
                  <li key={i}>
                    <span className="font-medium">{s.name}</span>
                    {s.priceAed ? ` · AED ${s.priceAed}` : ''}
                    {s.description ? ` — ${s.description}` : ''}
                  </li>
                ))}
              </ul>
            </dd>
          </dl>

          <div className="flex flex-wrap items-start gap-4">
            <form action={approveApplication}>
              <input type="hidden" name="id" value={a.id} />
              <Button type="submit" size="compact">
                {t('approve')}
              </Button>
            </form>
            <form
              action={rejectApplication}
              className="flex flex-1 flex-wrap gap-2"
            >
              <input type="hidden" name="id" value={a.id} />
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
                {t('reject')}
              </Button>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}
