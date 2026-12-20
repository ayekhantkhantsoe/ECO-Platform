import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { ProductImage } from '@/components/product/product-image';
import { PurchasePanel } from '@/components/product/purchase-panel';
import { Link } from '@/i18n/navigation';
import { getProduct } from '@/lib/catalog-api';
import { pick } from '@/lib/localized';

/** S2 product detail (S9 in Arabic — the layout mirrors through logical CSS). */
export default function ProductPage({
  params,
}: PageProps<'/[locale]/product/[slug]'>) {
  return (
    <Suspense fallback={<ProductFallback />}>
      <Product params={params} />
    </Suspense>
  );
}

async function Product({
  params,
}: Pick<PageProps<'/[locale]/product/[slug]'>, 'params'>) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();

  const t = await getTranslations('product');
  const locale = await getLocale();
  const name = pick(product.name, locale);
  const description = pick(product.description, locale);
  const category = product.category;

  return (
    <div className="flex flex-col gap-6 py-6 lg:py-8">
      <nav
        aria-label={t('breadcrumb')}
        className="text-sm text-muted-foreground"
      >
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/shop" className="hover:underline">
              {t('shop')}
            </Link>
          </li>
          {category?.parent ? (
            <li className="flex items-center gap-1.5">
              <span aria-hidden>/</span>
              <Link
                href={`/category/${category.parent.slug}`}
                className="hover:underline"
              >
                {pick(category.parent.name, locale).value}
              </Link>
            </li>
          ) : null}
          {category ? (
            <li className="flex items-center gap-1.5">
              <span aria-hidden>/</span>
              <Link
                href={`/category/${category.slug}`}
                className="hover:underline"
              >
                {pick(category.name, locale).value}
              </Link>
            </li>
          ) : null}
        </ol>
      </nav>

      <div className="flex flex-col gap-8 lg:flex-row lg:gap-12">
        <div className="flex flex-col gap-3 lg:w-[55%]">
          <ProductImage
            image={product.images[0] ?? null}
            name={name.value}
            className="aspect-[4/5] w-full"
            sizes="(min-width: 1024px) 55vw, 100vw"
            priority
          />
          {product.images.length > 1 ? (
            <ul className="grid grid-cols-4 gap-3">
              {product.images.slice(1).map((image, i) => (
                <li key={image.url}>
                  <ProductImage
                    image={image}
                    name={t('imageOf', { n: i + 2, name: name.value })}
                    className="aspect-square w-full"
                    sizes="(min-width: 1024px) 14vw, 25vw"
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="flex flex-col gap-6 lg:flex-1">
          <div className="flex flex-col gap-2">
            {product.brand ? (
              <span className="text-sm text-muted-foreground">
                {product.brand}
              </span>
            ) : null}
            <h1
              lang={name.fallback ? name.lang : undefined}
              className="text-[28px] leading-9 font-semibold lg:text-[34px] lg:leading-11"
            >
              {name.value}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t.rich('soldBy', {
                shop: product.shop.name,
                link: (chunks) => (
                  <Link
                    href={`/shops/${product.shop.slug}`}
                    className="font-semibold text-foreground underline-offset-4 hover:underline"
                  >
                    <bdi>{chunks}</bdi>
                  </Link>
                ),
              })}
            </p>
          </div>

          <PurchasePanel product={product} name={name.value} />

          {description.value ? (
            <section aria-labelledby="details" className="border-t pt-5">
              <h2 id="details" className="mb-2 font-semibold">
                {t('details')}
              </h2>
              {description.fallback ? (
                <p className="mb-2 text-sm text-muted-foreground">
                  {t('englishOnly')}
                </p>
              ) : null}
              <p
                lang={description.fallback ? description.lang : undefined}
                className="leading-relaxed text-muted-foreground"
              >
                {description.value}
              </p>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ProductFallback() {
  return (
    <div
      aria-hidden
      className="flex animate-pulse flex-col gap-8 py-8 lg:flex-row"
    >
      <div className="aspect-[4/5] rounded-lg bg-muted lg:w-[55%]" />
      <div className="flex flex-1 flex-col gap-4">
        <div className="h-10 w-2/3 rounded-md bg-muted" />
        <div className="h-8 w-1/3 rounded-md bg-muted" />
        <div className="h-12 rounded-md bg-muted" />
        <div className="h-12 rounded-md bg-muted" />
      </div>
    </div>
  );
}
