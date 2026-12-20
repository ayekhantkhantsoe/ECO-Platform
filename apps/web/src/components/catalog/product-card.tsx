import type { ProductCard as Card } from '@eco/shared';
import { getLocale, getTranslations } from 'next-intl/server';

import { ProductImage } from '@/components/product/product-image';
import { Link } from '@/i18n/navigation';
import { formatPrice, pick } from '@/lib/localized';

/**
 * C1 product card. The whole card is one link (no nested buttons, spec §6 ProductCard);
 * variant choice happens on the product page.
 */
export async function ProductCard({ product }: { product: Card }) {
  const t = await getTranslations('catalog.card');
  const locale = await getLocale();
  const name = pick(product.name, locale);
  const price = formatPrice(product.price, locale);

  return (
    <Link
      href={`/product/${product.slug}`}
      className="group flex flex-col gap-1.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
    >
      <ProductImage
        image={product.image}
        name={name.value}
        className="aspect-[4/5] w-full"
      />
      {product.brand ? (
        <span className="mt-1.5 text-sm text-muted-foreground">
          {product.brand}
        </span>
      ) : null}
      <span
        lang={name.fallback ? name.lang : undefined}
        className="font-medium group-hover:underline"
      >
        {name.value}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        {product.compareAt ? (
          <>
            <span className="font-semibold text-success tabular-nums">
              <span className="sr-only">{t('salePrice')} </span>
              <bdi>{price}</bdi>
            </span>
            <s className="text-sm text-muted-foreground tabular-nums">
              <span className="sr-only">{t('formerPrice')} </span>
              <bdi>{formatPrice(product.compareAt, locale)}</bdi>
            </s>
          </>
        ) : (
          <span className="font-semibold tabular-nums">
            <bdi>{price}</bdi>
          </span>
        )}
      </span>
      {!product.inStock ? (
        <span className="text-sm text-muted-foreground">{t('soldOut')}</span>
      ) : product.fewLeft ? (
        <span className="text-sm font-medium text-warning">
          {t('fewLeft', { count: product.fewLeft })}
        </span>
      ) : product.colorCount > 1 ? (
        <span className="text-sm text-muted-foreground">
          {t('colors', { count: product.colorCount })}
        </span>
      ) : null}
    </Link>
  );
}
