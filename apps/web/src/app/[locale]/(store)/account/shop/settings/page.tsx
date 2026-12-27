import { MAX_DELIVERY_FEE_MINOR, type ShopSettingsView } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { apiAsUser } from '@/lib/api-server';
import { param } from '@/lib/auth/paths';
import { saveShopSettings } from '@/lib/seller/settings-actions';

type Search = Promise<{
  saved?: string | string[];
  error?: string | string[];
}>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('shopSettings');
  return { title: t('title'), robots: { index: false } };
}

/** Seller: how much my shop charges for delivery (M3). */
export default async function ShopSettingsPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const t = await getTranslations('shopSettings');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
          {t('title')}
        </h1>
        <Button asChild variant="outline">
          <Link href="/account/shop">{t('backToShop')}</Link>
        </Button>
      </div>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: Search }) {
  await connection();
  const t = await getTranslations('shopSettings');
  const locale = await getLocale();
  const query = await searchParams;

  let settings: ShopSettingsView;
  try {
    settings = await apiAsUser<ShopSettingsView>('/seller/shop/settings');
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return <FormMessage tone="info">{t('noShop')}</FormMessage>;
    }
    throw error;
  }

  const major = (minor: number) => (minor / 100).toFixed(2);
  const field =
    'h-11 w-full max-w-xs rounded-md border border-input bg-card px-3 text-sm';
  return (
    <>
      {param(query.saved) === '1' ? (
        <FormMessage tone="success">{t('saved')}</FormMessage>
      ) : null}
      {param(query.error) === '1' ? (
        <FormMessage tone="error">{t('failed')}</FormMessage>
      ) : null}
      <form action={saveShopSettings} className="flex flex-col gap-5">
        <input type="hidden" name="locale" value={locale} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{t('fee')}</span>
          <input
            name="fee"
            type="number"
            required
            min={0}
            max={MAX_DELIVERY_FEE_MINOR / 100}
            step="0.01"
            defaultValue={major(settings.deliveryFeeMinor)}
            className={field}
            dir="ltr"
          />
          <span className="text-muted-foreground">{t('feeHelp')}</span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{t('freeOver')}</span>
          <input
            name="freeOver"
            type="number"
            min={1}
            step="0.01"
            defaultValue={
              settings.freeDeliveryOverMinor === null
                ? ''
                : major(settings.freeDeliveryOverMinor)
            }
            className={field}
            dir="ltr"
          />
          <span className="text-muted-foreground">{t('freeOverHelp')}</span>
        </label>
        <div>
          <Button type="submit">{t('save')}</Button>
        </div>
      </form>
    </>
  );
}
