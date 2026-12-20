import type { CheckoutGroup, Currency } from '@eco/shared';
import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/navigation';
import { formatPrice, optionText, pickText } from '@/lib/localized';

import { ProductImage } from '@/components/product/product-image';

type Row = {
  productSlug: string;
  name: Record<string, string | undefined>;
  options: Record<string, string>;
  imageUrl: string | null;
  quantity: number;
  lineTotalMinor: number;
  issue?: 'UNAVAILABLE' | 'NOT_ENOUGH_STOCK' | 'OWN_PRODUCT' | null;
};

/** One shop's part of an order or checkout: lines, then the shop's subtotal and delivery. */
export async function ShopLines({
  shopName,
  lines,
  subtotalMinor,
  deliveryMinor,
  currency,
  locale,
}: {
  shopName: string;
  lines: (Row & { key: string })[];
  subtotalMinor: number;
  deliveryMinor: number;
  currency: Currency;
  locale: string;
}) {
  const t = await getTranslations('checkout');
  const money = (amountMinor: number) =>
    formatPrice({ amountMinor, currency }, locale);
  return (
    <section
      aria-label={t('shopLabel', { shop: shopName })}
      className="flex flex-col gap-4 rounded-xl border bg-card p-4"
    >
      <h3 className="font-semibold">{t('soldBy', { shop: shopName })}</h3>
      <ul className="flex flex-col gap-4">
        {lines.map((l) => {
          const name = pickText(l.name, locale);
          return (
            <li key={l.key} className="flex gap-3">
              <ProductImage
                image={l.imageUrl ? { url: l.imageUrl } : null}
                name={name}
                sizes="64px"
                className="h-20 w-16 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <Link
                  href={`/product/${l.productSlug}`}
                  className="font-medium hover:underline"
                >
                  {name}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {optionText(l.options)} ·{' '}
                  {t('quantity', { count: l.quantity })}
                </p>
                {l.issue ? (
                  <p role="alert" className="text-sm text-destructive">
                    {t(`issues.${l.issue}`)}
                  </p>
                ) : null}
              </div>
              <p className="shrink-0 font-medium">{money(l.lineTotalMinor)}</p>
            </li>
          );
        })}
      </ul>
      <dl className="flex flex-col gap-1 border-t pt-3 text-sm">
        <div className="flex justify-between">
          <dt>{t('subtotal')}</dt>
          <dd>{money(subtotalMinor)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{t('delivery')}</dt>
          <dd>{money(deliveryMinor)}</dd>
        </div>
      </dl>
    </section>
  );
}

export type { CheckoutGroup };
