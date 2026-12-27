import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { ProductImage } from '@/components/product/product-image';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { pick, formatPrice } from '@/lib/localized';
import { getMyProducts } from '@/lib/seller/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('myShop'), robots: { index: false } };
}

/** The seller's product list. */
export default async function MyShopPage() {
  const t = await getTranslations('account.shop');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
          {t('title')}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/account/shop/orders">{t('orders.title')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/account/shop/settings">{t('deliverySettings')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/account/shop/inbox">{t('inboxLink')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/account/shop/payouts">{t('payoutsLink')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/account/shop/returns">{t('orders.returns')}</Link>
          </Button>
          <Button asChild>
            <Link href="/account/shop/products/new">{t('newProduct')}</Link>
          </Button>
        </div>
      </div>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Products />
      </Suspense>
    </div>
  );
}

async function Products() {
  await connection();
  const t = await getTranslations('account.shop');
  const locale = await getLocale();

  let products;
  try {
    products = await getMyProducts();
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      const body = error.body as {
        code?: string;
        status?: string;
        reason?: string;
      } | null;
      // The shop exists but staff suspended it: say why.
      if (body?.code === 'SHOP_NOT_ACTIVE' && body.status === 'SUSPENDED') {
        return (
          <FormMessage tone="error">
            {t('suspended', { reason: body.reason ?? '' })}
          </FormMessage>
        );
      }
      // No approved shop yet: point to the application.
      return (
        <FormMessage tone="info">
          {t('noShop')}{' '}
          <Link href="/account/sell" className="underline">
            {t('goApply')}
          </Link>
        </FormMessage>
      );
    }
    throw error;
  }

  if (products.length === 0) {
    return <p className="text-muted-foreground">{t('empty')}</p>;
  }

  return (
    <ul className="flex flex-col gap-4">
      {products.map((p) => {
        const name = pick(p.name, locale).value;
        return (
          <li
            key={p.id}
            className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4"
          >
            <ProductImage
              image={p.cover ? { url: p.cover } : null}
              name={name}
              sizes="80px"
              className="h-24 w-20 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{name}</p>
              <p className="text-sm text-muted-foreground">
                {t(`statuses.${p.status}`)} ·{' '}
                {t('fromPrice', {
                  price: formatPrice(
                    { amountMinor: p.priceFromMinor, currency: 'AED' },
                    locale,
                  ),
                })}{' '}
                · {t('stockCount', { count: p.stockTotal })} ·{' '}
                {t('photoCount', { count: p.imageCount })}
              </p>
              {p.hiddenReason !== null ? (
                <p className="mt-1 text-sm text-destructive">
                  {t('hiddenByStaff', { reason: p.hiddenReason })}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="compact">
                <Link href={`/account/shop/products/${p.id}`}>{t('edit')}</Link>
              </Button>
              <Button asChild variant="outline" size="compact">
                <Link href={`/account/shop/products/${p.id}/images`}>
                  {t('photos')}
                </Link>
              </Button>
              {p.status === 'ACTIVE' && p.hiddenReason === null ? (
                <Button asChild variant="ghost" size="compact">
                  <Link href={`/product/${p.slug}`}>{t('view')}</Link>
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
