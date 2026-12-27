import { money, type RequestDraft } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { errorKey } from '@/components/conversations/thread-view';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { errorCode } from '@/lib/api-server';
import { param } from '@/lib/auth/paths';
import { createRequest } from '@/lib/conversations/actions';
import { getRequestDraft } from '@/lib/conversations/data';
import { formatPrice, optionText, pickText } from '@/lib/localized';

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('conversations');
  return { title: t('newTitle'), robots: { index: false } };
}

/** A new request, from a product page (`?variant=`) or a shop's bag lines (`?shop=`). */
export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const t = await getTranslations('conversations');
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">{t('newTitle')}</h1>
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
  const t = await getTranslations('conversations');
  const locale = await getLocale();
  const search = await searchParams;

  const query = new URLSearchParams();
  for (const key of ['variant', 'qty', 'shop']) {
    const value = param(search[key]);
    if (value) query.set(key, value);
  }

  let draft: RequestDraft;
  try {
    draft = await getRequestDraft(query.toString());
  } catch (error) {
    if (error instanceof ApiError && [400, 409].includes(error.status)) {
      return (
        <FormMessage tone="error">
          {t(errorKey(errorCode(error) ?? ''))}
        </FormMessage>
      );
    }
    throw error;
  }
  if (draft.type === 'BUNDLE_OFFER' && draft.items.length < 2) {
    return <FormMessage tone="info">{t('bundleNeedsTwo')}</FormMessage>;
  }

  const price = (minor: number) => formatPrice(money(minor, 'AED'), locale);
  const error = param(search.error);
  return (
    <form action={createRequest} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="type" value={draft.type} />
      <input type="hidden" name="query" value={query.toString()} />
      {error ? (
        <FormMessage tone="error">{t(errorKey(error))}</FormMessage>
      ) : null}
      <p className="text-muted-foreground">
        {t(`types.${draft.type}`)} · <bdi>{draft.shopName}</bdi>
      </p>
      <ul className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
        {draft.items.map((i) => (
          <li key={i.variantId} className="flex justify-between gap-2">
            <input
              type="hidden"
              name={`qty_${i.variantId}`}
              value={i.quantity}
            />
            <span>
              <bdi>{pickText(i.name, locale)}</bdi>{' '}
              <span className="text-muted-foreground">
                <bdi>{optionText(i.options)}</bdi> × {i.quantity}
              </span>
            </span>
            <bdi>{price(i.listPriceMinor * i.quantity)}</bdi>
          </li>
        ))}
      </ul>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">{t('yourOffer')}</span>
        <input
          name="proposal"
          type="number"
          min={0.01}
          step="0.01"
          className="h-11 w-full max-w-xs rounded-md border border-input bg-card px-3"
          dir="ltr"
        />
        <span className="text-muted-foreground">{t('yourOfferHelp')}</span>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">{t('message')}</span>
        <textarea
          name="message"
          required
          maxLength={1000}
          rows={4}
          className="w-full rounded-md border border-input bg-card p-3"
          dir="auto"
        />
      </label>
      <div>
        <Button type="submit">{t('sendRequest')}</Button>
      </div>
    </form>
  );
}
