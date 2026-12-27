import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ReturnCard } from '@/components/returns/return-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { cancelReturn, disputeReturn } from '@/lib/returns/actions';
import { getMyReturn } from '@/lib/returns/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('returns'), robots: { index: false } };
}

export default async function ReturnPage({
  params,
}: {
  params: Promise<{ returnId: string }>;
}) {
  const t = await getTranslations('returns');
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/account/returns"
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
    value = await getMyReturn(returnId);
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }

  return (
    <>
      <ReturnCard value={value} />
      {value.status === 'REQUESTED' ? (
        <p className="text-sm text-muted-foreground">{t('waitingForShop')}</p>
      ) : null}
      {value.status === 'APPROVED' ? (
        <p className="text-sm text-muted-foreground">
          {t(`sendBack.${value.returnShippingBy}`)}
        </p>
      ) : null}
      {value.status === 'DISPUTED' ? (
        <p className="text-sm text-muted-foreground">{t('waitingForStaff')}</p>
      ) : null}

      {value.status === 'REQUESTED' || value.status === 'APPROVED' ? (
        <form action={cancelReturn}>
          <input type="hidden" name="id" value={value.id} />
          <Button type="submit" variant="outline" size="compact">
            {t('cancel')}
          </Button>
        </form>
      ) : null}

      {value.status === 'REJECTED' ? (
        <form
          action={disputeReturn}
          className="flex flex-col gap-2 rounded-xl border bg-card p-4"
        >
          <h2 className="font-semibold">{t('disputeTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('disputeHelp')}</p>
          <input type="hidden" name="id" value={value.id} />
          <textarea
            name="note"
            required
            minLength={3}
            maxLength={1000}
            rows={3}
            aria-label={t('disputeNote')}
            placeholder={t('disputePlaceholder')}
            className="rounded-md border border-input bg-card px-3 py-2 text-sm"
          />
          <div>
            <Button type="submit" size="compact">
              {t('dispute')}
            </Button>
          </div>
        </form>
      ) : null}
    </>
  );
}
