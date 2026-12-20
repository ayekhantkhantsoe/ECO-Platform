import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { Button } from '@/components/ui/button';
import { ProductImage } from '@/components/product/product-image';
import { Link } from '@/i18n/navigation';
import { hideProduct, restoreProduct } from '@/lib/admin/moderation-actions';
import { getAdminProducts } from '@/lib/admin/moderation';
import { formatPrice, pick } from '@/lib/localized';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminCatalog'), robots: { index: false } };
}

type Search = { q?: string; hidden?: string };

/** Staff: find any product and hide it from customers (or bring it back). */
export default async function AdminCatalogPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const t = await getTranslations('admin.catalog');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">{t('title')}</h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <Products searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Products({ searchParams }: { searchParams: Promise<Search> }) {
  await connection();
  const t = await getTranslations('admin.catalog');
  const locale = await getLocale();
  const { q, hidden } = await searchParams;
  const onlyHidden = hidden === '1';
  const products = await getAdminProducts({ q, hidden: onlyHidden });

  return (
    <>
      <form className="flex flex-wrap items-center gap-3" role="search">
        <input
          name="q"
          defaultValue={q ?? ''}
          placeholder={t('search')}
          aria-label={t('search')}
          className="h-10 min-w-56 flex-1 rounded-md border border-input bg-card px-3 text-sm"
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="hidden"
            value="1"
            defaultChecked={onlyHidden}
          />
          {t('onlyHidden')}
        </label>
        <Button type="submit" size="compact">
          {t('apply')}
        </Button>
      </form>

      {products.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {products.map((p) => {
            const isHidden = p.hiddenAt !== null;
            return (
              <li
                key={p.id}
                className="flex flex-col gap-3 rounded-xl border bg-card p-4"
              >
                <div className="flex flex-wrap items-center gap-4">
                  <ProductImage
                    image={p.cover ? { url: p.cover } : null}
                    name={pick(p.name, locale).value}
                    sizes="64px"
                    className="size-16 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {pick(p.name, locale).value}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {p.shop.name} ·{' '}
                      {formatPrice(
                        { amountMinor: p.priceFromMinor, currency: 'AED' },
                        locale,
                      )}{' '}
                      · {t(`statuses.${p.status}`)}
                      {p.shop.status !== 'ACTIVE'
                        ? ` · ${t('shopNotActive')}`
                        : ''}
                    </p>
                  </div>
                  {p.status === 'ACTIVE' ? (
                    <Button asChild variant="ghost" size="compact">
                      <Link href={`/product/${p.slug}`}>{t('view')}</Link>
                    </Button>
                  ) : null}
                </div>

                {isHidden ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="flex-1 text-sm text-destructive">
                      {t('hiddenBecause', { reason: p.hiddenReason ?? '' })}
                    </p>
                    <form action={restoreProduct}>
                      <input type="hidden" name="id" value={p.id} />
                      <Button type="submit" variant="outline" size="compact">
                        {t('restore')}
                      </Button>
                    </form>
                  </div>
                ) : (
                  <form action={hideProduct} className="flex flex-wrap gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={500}
                      placeholder={t('reasonPlaceholder')}
                      aria-label={t('reason')}
                      className="h-10 min-w-48 flex-1 rounded-md border border-input bg-card px-3 text-sm"
                    />
                    <Button type="submit" variant="outline" size="compact">
                      {t('hide')}
                    </Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
