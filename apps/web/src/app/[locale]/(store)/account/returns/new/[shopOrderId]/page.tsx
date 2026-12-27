import { RETURN_REASONS, returnShippingPayer } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { ProductImage } from '@/components/product/product-image';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { param } from '@/lib/auth/paths';
import { formatDate, formatPrice, optionText, pickText } from '@/lib/localized';
import { requestReturn } from '@/lib/returns/actions';
import { getReturnOptions } from '@/lib/returns/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('returns'), robots: { index: false } };
}

/** Customer: choose what to send back and why. */
export default async function NewReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ shopOrderId: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const t = await getTranslations('returns');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('newTitle')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Form params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({
  params,
  searchParams,
}: {
  params: Promise<{ shopOrderId: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  await connection();
  const t = await getTranslations('returns');
  const locale = await getLocale();
  const { shopOrderId } = await params;
  const error = param((await searchParams).error);

  let options;
  try {
    options = await getReturnOptions(shopOrderId);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      return <FormMessage tone="info">{t('notReturnable')}</FormMessage>;
    }
    if (e instanceof ApiError && [400, 404].includes(e.status)) notFound();
    throw e;
  }

  const anyAvailable = options.items.some((i) => i.available > 0);
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t('forOrder', {
          order: options.order.number,
          shop: options.shop.name,
        })}{' '}
        · {t('until', { date: formatDate(options.deadline, locale) })}
      </p>
      {error ? (
        <FormMessage tone="error">{t(errorKey(error))}</FormMessage>
      ) : null}
      {!anyAvailable ? (
        <FormMessage tone="info">{t('nothingLeft')}</FormMessage>
      ) : (
        <form action={requestReturn} className="flex flex-col gap-6">
          <input type="hidden" name="shopOrderId" value={options.shopOrderId} />
          <input type="hidden" name="locale" value={locale} />

          <fieldset className="flex flex-col gap-3">
            <legend className="font-semibold">{t('whichItems')}</legend>
            {options.items.map((i) => (
              <label
                key={i.orderItemId}
                className="flex items-center gap-3 rounded-xl border bg-card p-3"
              >
                <ProductImage
                  image={i.imageUrl ? { url: i.imageUrl } : null}
                  name={pickText(i.name, locale)}
                  sizes="56px"
                  className="size-14 shrink-0"
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium">
                    {pickText(i.name, locale)}
                  </span>
                  <span className="block text-muted-foreground">
                    {optionText(i.options)}{' '}
                    {formatPrice(
                      {
                        amountMinor: i.unitPriceMinor,
                        currency: options.currency,
                      },
                      locale,
                    )}
                  </span>
                </span>
                {i.available > 0 ? (
                  <input
                    type="number"
                    name={`qty_${i.orderItemId}`}
                    min={0}
                    max={i.available}
                    defaultValue={0}
                    aria-label={t('quantityOf', { max: i.available })}
                    className="h-10 w-20 rounded-md border border-input bg-card px-2 text-sm"
                  />
                ) : (
                  <span className="text-sm text-muted-foreground">
                    {t('alreadyReturned')}
                  </span>
                )}
              </label>
            ))}
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="font-semibold">{t('whyReturn')}</legend>
            {RETURN_REASONS.map((reason, index) => (
              <label key={reason} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="reason"
                  value={reason}
                  required
                  defaultChecked={index === 0}
                  className="mt-1"
                />
                <span>
                  {t(`reasons.${reason}`)}
                  <span className="block text-muted-foreground">
                    {t(`shippingBy.${returnShippingPayer(reason)}`)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-semibold">{t('tellUsMore')}</span>
            <textarea
              name="note"
              required
              minLength={3}
              maxLength={1000}
              rows={4}
              className="rounded-md border border-input bg-card px-3 py-2"
            />
          </label>

          <p className="text-sm text-muted-foreground">{t('refundExplain')}</p>
          <div className="flex gap-3">
            <Button type="submit">{t('submit')}</Button>
            <Button asChild variant="outline">
              <Link href={`/account/orders/${options.order.id}`}>
                {t('backToOrder')}
              </Link>
            </Button>
          </div>
        </form>
      )}
    </>
  );
}

const ERROR_KEYS = [
  'reason',
  'items',
  'note',
  'windowClosed',
  'quantity',
  'failed',
] as const;

function errorKey(code: string | undefined) {
  const known = ERROR_KEYS.find((k) => k === code) ?? 'failed';
  return `errors.${known}` as const;
}
