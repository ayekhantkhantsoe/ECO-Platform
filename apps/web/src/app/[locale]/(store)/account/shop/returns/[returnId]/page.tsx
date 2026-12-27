import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ReturnCard } from '@/components/returns/return-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import {
  approveReturn,
  markReturnReceived,
  rejectReturn,
} from '@/lib/returns/actions';
import { getShopReturn } from '@/lib/returns/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('returns'), robots: { index: false } };
}

export default async function ShopReturnPage({
  params,
}: {
  params: Promise<{ returnId: string }>;
}) {
  const t = await getTranslations('returns');
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/account/shop/returns"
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
    value = await getShopReturn(returnId);
  } catch (error) {
    if (error instanceof ApiError && [400, 403, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }

  return (
    <>
      <ReturnCard value={value} view="seller" />

      {value.status === 'REQUESTED' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <form
            action={approveReturn}
            className="flex flex-col gap-2 rounded-xl border bg-card p-4"
          >
            <h2 className="font-semibold">{t('approveTitle')}</h2>
            <input type="hidden" name="id" value={value.id} />
            <textarea
              name="note"
              maxLength={1000}
              rows={3}
              aria-label={t('sellerNote')}
              placeholder={t('approvePlaceholder')}
              className="rounded-md border border-input bg-card px-3 py-2 text-sm"
            />
            <div>
              <Button type="submit" size="compact">
                {t('approve')}
              </Button>
            </div>
          </form>
          <form
            action={rejectReturn}
            className="flex flex-col gap-2 rounded-xl border bg-card p-4"
          >
            <h2 className="font-semibold">{t('rejectTitle')}</h2>
            <input type="hidden" name="id" value={value.id} />
            <textarea
              name="note"
              required
              minLength={3}
              maxLength={1000}
              rows={3}
              aria-label={t('sellerNote')}
              placeholder={t('rejectPlaceholder')}
              className="rounded-md border border-input bg-card px-3 py-2 text-sm"
            />
            <div>
              <Button type="submit" variant="outline" size="compact">
                {t('reject')}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {value.status === 'APPROVED' ? (
        <form
          action={markReturnReceived}
          className="flex flex-col gap-2 rounded-xl border bg-card p-4"
        >
          <h2 className="font-semibold">{t('receivedTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('receivedHelp')}</p>
          <input type="hidden" name="id" value={value.id} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="restock" />
            <span>{t('restock')}</span>
          </label>
          <div>
            <Button type="submit" size="compact">
              {t('received')}
            </Button>
          </div>
        </form>
      ) : null}

      {value.status === 'DISPUTED' ? (
        <p className="text-sm text-muted-foreground">{t('waitingForStaff')}</p>
      ) : null}
    </>
  );
}
