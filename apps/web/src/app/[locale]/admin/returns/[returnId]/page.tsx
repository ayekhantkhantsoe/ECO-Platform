import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ReturnCard } from '@/components/returns/return-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { resolveReturn } from '@/lib/returns/actions';
import { getAdminReturn } from '@/lib/returns/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminReturns'), robots: { index: false } };
}

export default async function AdminReturnPage({
  params,
}: {
  params: Promise<{ returnId: string }>;
}) {
  const t = await getTranslations('returns');
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/returns"
        className="text-sm font-semibold text-primary hover:underline"
      >
        {t('back')}
      </Link>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <One params={params} />
      </Suspense>
    </div>
  );
}

async function One({ params }: { params: Promise<{ returnId: string }> }) {
  await connection();
  const t = await getTranslations('returns');
  const { returnId } = await params;
  let value;
  try {
    value = await getAdminReturn(returnId);
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }

  return (
    <>
      <ReturnCard value={value} view="staff" />
      {value.status === 'DISPUTED' ? (
        <form
          action={resolveReturn}
          className="flex flex-col gap-3 rounded-xl border bg-card p-4"
        >
          <h2 className="font-semibold">{t('decideTitle')}</h2>
          <input type="hidden" name="id" value={value.id} />
          <label className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="decision"
              value="REFUND"
              required
              className="mt-1"
            />
            <span>{t('decisionRefund')}</span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="decision"
              value="UPHOLD"
              className="mt-1"
            />
            <span>{t('decisionUphold')}</span>
          </label>
          <textarea
            name="note"
            required
            minLength={3}
            maxLength={1000}
            rows={3}
            aria-label={t('staffNote')}
            placeholder={t('staffPlaceholder')}
            className="rounded-md border border-input bg-card px-3 py-2 text-sm"
          />
          <div>
            <Button type="submit" size="compact">
              {t('decide')}
            </Button>
          </div>
        </form>
      ) : null}
    </>
  );
}
