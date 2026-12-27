import { addressLines, isDeliveryCountry } from '@eco/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import {
  PlaceOrderForm,
  type AddressChoice,
} from '@/components/checkout/place-order-form';
import { ShopLines } from '@/components/checkout/order-summary';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getAddresses } from '@/lib/account/data';
import { countryName, formatPrice } from '@/lib/localized';
import { getCheckoutSummary } from '@/lib/orders/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('checkout'), robots: { index: false } };
}

/** S5 — Delivery and review. Payment is the next page. Needs a signed-in user (proxy.ts). */
export default async function CheckoutPage() {
  const t = await getTranslations('checkout');
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 py-6 lg:py-8">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('title')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-96 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Checkout />
      </Suspense>
    </div>
  );
}

async function Checkout() {
  await connection();
  const t = await getTranslations('checkout');
  const locale = await getLocale();
  const [summary, addresses] = await Promise.all([
    getCheckoutSummary(),
    getAddresses(),
  ]);

  if (summary.groups.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border bg-card p-6">
        <p className="font-semibold">{t('emptyTitle')}</p>
        <Button asChild>
          <Link href="/shop">{t('keepShopping')}</Link>
        </Button>
      </div>
    );
  }

  const choices: AddressChoice[] = addresses.map((a) => ({
    id: a.id,
    title: a.label ?? countryName(a.countryCode, locale),
    recipient: a.recipient,
    lines: [...addressLines(a), countryName(a.countryCode, locale)],
    phone: a.phone,
    deliverable: isDeliveryCountry(a.countryCode),
  }));
  const selected =
    addresses.find((a) => a.isDefault && isDeliveryCountry(a.countryCode)) ??
    addresses.find((a) => isDeliveryCountry(a.countryCode));
  const money = (amountMinor: number) =>
    formatPrice({ amountMinor, currency: summary.currency }, locale);

  return (
    <>
      {summary.canPlace ? null : (
        <FormMessage tone="error">
          {t('fixBag')}{' '}
          <Link href="/cart" className="underline">
            {t('goToBag')}
          </Link>
        </FormMessage>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{t('review')}</h2>
        {summary.groups.map((g) => (
          <div key={g.shop.id} className="flex flex-col gap-1">
            <ShopLines
              shopName={g.shop.name}
              lines={g.lines.map((l) => ({ ...l, key: l.variantId }))}
              subtotalMinor={g.subtotalMinor}
              deliveryMinor={g.deliveryMinor}
              currency={summary.currency}
              locale={locale}
            />
            {g.freeDeliveryOverMinor !== null ? (
              <p className="text-sm text-muted-foreground">
                {g.subtotalMinor >= g.freeDeliveryOverMinor
                  ? t('freeDeliveryReached', { shop: g.shop.name })
                  : t('freeDeliveryMore', {
                      shop: g.shop.name,
                      amount: money(g.freeDeliveryOverMinor - g.subtotalMinor),
                    })}
              </p>
            ) : null}
          </div>
        ))}
        <dl className="flex flex-col gap-1 rounded-xl border bg-card p-4">
          <div className="flex justify-between text-sm">
            <dt>{t('subtotal')}</dt>
            <dd>{money(summary.subtotalMinor)}</dd>
          </div>
          <div className="flex justify-between text-sm">
            <dt>{t('delivery')}</dt>
            <dd>{money(summary.deliveryMinor)}</dd>
          </div>
          <div className="flex justify-between border-t pt-2 text-lg font-semibold">
            <dt>{t('total')}</dt>
            <dd>{money(summary.totalMinor)}</dd>
          </div>
          <p className="text-sm text-muted-foreground">
            {t('vat', { amount: money(summary.vatMinor) })}
          </p>
        </dl>
      </section>

      {choices.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border bg-card p-6">
          <p className="font-semibold">{t('noAddress')}</p>
          <Button asChild>
            <Link href="/account/addresses/new">{t('addAddress')}</Link>
          </Button>
        </div>
      ) : (
        <PlaceOrderForm
          addresses={choices}
          selectedId={selected?.id ?? null}
          expectedTotalMinor={summary.totalMinor}
          idempotencyKey={crypto.randomUUID()}
          totalLabel={money(summary.totalMinor)}
          disabled={!summary.canPlace}
        />
      )}
    </>
  );
}
