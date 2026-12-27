'use client';

import type { CartLineView, CartShopGroup, MergeReport } from '@eco/shared';
import {
  AlertCircle,
  ArrowDown,
  Check,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';

import { ProductImage } from '@/components/product/product-image';
import { QuantityStepper } from '@/components/product/purchase-panel';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { useCart, type BagError } from '@/lib/cart/cart-provider';
import { formatPrice, optionText, pick } from '@/lib/localized';
import { cn } from '@/lib/utils';

/** B1 bag, B3 empty bag, A9 notice after the device bag merged into the account. */
export function BagView() {
  const t = useTranslations('bag');
  const locale = useLocale();
  const { status, mode, cart, merge, dismissMerge, reload, add, setSaved } =
    useCart();
  const [removed, setRemoved] = useState<{
    line: CartLineView;
    name: string;
  } | null>(null);
  const [error, setError] = useState<BagError | null>(null);

  if (status === 'loading' || (status === 'ready' && !cart))
    return <BagFallback />;
  if (status === 'error' || !cart) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-4 rounded-lg border bg-card p-6"
      >
        <p className="font-semibold">{t('loadError')}</p>
        <Button variant="outline" onClick={reload}>
          {t('retry')}
        </Button>
      </div>
    );
  }

  const active = cart.lines.filter((l) => !l.savedForLater);
  const saved = cart.lines.filter((l) => l.savedForLater);
  const lineById = new Map(cart.lines.map((l) => [l.variantId, l]));

  async function undo() {
    if (!removed) return;
    const { line } = removed;
    setRemoved(null);
    const result = await add(
      line.variantId,
      line.quantity,
      line.unitPrice?.amountMinor,
    );
    if (result.ok && line.savedForLater) await setSaved(line.variantId, true);
    if (!result.ok) setError(result.error);
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('title')}
        {cart.itemCount ? (
          <span className="text-xl font-normal text-muted-foreground">
            {' '}
            · {t('items', { count: cart.itemCount })}
          </span>
        ) : null}
      </h1>

      {merge && merge.lines.length ? (
        <MergeNotice merge={merge} onDismiss={dismissMerge} />
      ) : null}

      {removed ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3"
        >
          <span>{t('removed', { name: removed.name })}</span>
          <Button variant="link" className="h-auto p-0" onClick={undo}>
            {t('undo')}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive">
          {t(`errors.${error}`)}
        </p>
      ) : null}

      {!active.length && !saved.length ? (
        <EmptyBag guest={mode === 'guest'} />
      ) : (
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {mode === 'guest' ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3.5">
                <span className="flex items-center gap-2.5">
                  <User aria-hidden className="size-5 text-primary" />
                  {t('guestNote')}
                </span>
                <Link
                  href={{ pathname: '/sign-in', query: { next: '/cart' } }}
                  className="font-semibold text-primary hover:underline"
                >
                  {t('guestSignIn')}
                </Link>
              </div>
            ) : null}

            {active.length ? (
              <section
                aria-label={t('itemsLabel')}
                className="flex flex-col gap-4"
              >
                {/* One card per shop: each seller prepares its own part of the order (D01a). */}
                {cart.groups.map((group) => (
                  <ShopGroup
                    key={group.shop?.id ?? 'unavailable'}
                    group={group}
                  >
                    {group.variantIds.flatMap((id) => {
                      const line = lineById.get(id);
                      return line
                        ? [
                            <BagLine
                              key={id}
                              line={line}
                              merge={merge}
                              onRemoved={(name) => setRemoved({ line, name })}
                              onError={setError}
                            />,
                          ]
                        : [];
                    })}
                  </ShopGroup>
                ))}
              </section>
            ) : (
              <p className="rounded-xl border bg-card p-6 text-muted-foreground">
                {t('allSaved')}
              </p>
            )}

            {saved.length ? (
              <section aria-labelledby="saved" className="flex flex-col gap-3">
                <h2 id="saved" className="text-lg font-semibold">
                  {t('savedTitle', { count: saved.length })}
                </h2>
                <ul className="rounded-xl border bg-card px-4 sm:px-6">
                  {saved.map((line) => (
                    <BagLine
                      key={line.variantId}
                      line={line}
                      merge={merge}
                      onRemoved={(name) => setRemoved({ line, name })}
                      onError={setError}
                    />
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <aside
            aria-labelledby="summary"
            className="flex flex-col gap-4 lg:sticky lg:top-28 lg:w-[360px]"
          >
            <div className="flex flex-col gap-4 rounded-xl border bg-card p-6">
              <h2 id="summary" className="text-lg font-semibold">
                {t('summary.title')}
              </h2>
              <dl className="flex flex-col gap-2.5">
                <div className="flex justify-between">
                  <dt>{t('summary.items', { count: cart.itemCount })}</dt>
                  <dd className="tabular-nums">
                    <bdi>{formatPrice(cart.subtotal, locale)}</bdi>
                  </dd>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <dt>{t('summary.delivery')}</dt>
                  <dd>{t('summary.deliveryLater')}</dd>
                </div>
                <div className="flex items-baseline justify-between border-t pt-3">
                  <dt className="font-semibold">
                    {t('summary.estimatedTotal')}
                  </dt>
                  <dd className="text-2xl font-semibold tabular-nums">
                    <bdi>{formatPrice(cart.subtotal, locale)}</bdi>
                  </dd>
                </div>
              </dl>
              <p className="text-end text-sm text-muted-foreground">
                {t('summary.vat', {
                  amount: formatPrice(cart.vatIncluded, locale),
                })}
              </p>
              {cart.itemCount ? (
                <Button asChild>
                  <Link href="/checkout">{t('summary.checkout')}</Link>
                </Button>
              ) : (
                <Button disabled>{t('summary.checkout')}</Button>
              )}
              <Button asChild variant="ghost">
                <Link href="/shop">{t('summary.continue')}</Link>
              </Button>
              {mode === 'guest' ? (
                <p className="text-sm text-muted-foreground">
                  {t('summary.guestCheckout')}
                </p>
              ) : null}
            </div>
            <p className="px-1 text-sm text-muted-foreground">
              {t('summary.payments')}
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}

function ShopGroup({
  group,
  children,
}: {
  group: CartShopGroup;
  children: ReactNode;
}) {
  const t = useTranslations('bag');
  const locale = useLocale();
  const shop = group.shop;
  return (
    <div
      role="group"
      aria-label={
        shop ? t('shopGroupLabel', { shop: shop.name }) : t('unavailableGroup')
      }
      className="rounded-xl border bg-card px-4 sm:px-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b py-3.5">
        <h3 className="font-semibold">
          {shop
            ? t.rich('shopGroup', {
                shop: shop.name,
                link: (chunks) => (
                  <Link
                    href={`/shops/${shop.slug}`}
                    className="underline-offset-4 hover:underline"
                  >
                    <bdi>{chunks}</bdi>
                  </Link>
                ),
              })
            : t('unavailableGroup')}
        </h3>
        {group.itemCount ? (
          <span className="text-sm text-muted-foreground tabular-nums">
            {t('items', { count: group.itemCount })} ·{' '}
            <bdi>{formatPrice(group.subtotal, locale)}</bdi>
          </span>
        ) : null}
      </div>
      <ul>{children}</ul>
      {shop && group.variantIds.length >= 2 ? (
        <p className="border-t py-3 text-sm">
          {t('bundlePrompt')}{' '}
          <Link
            href={`/account/conversations/new?shop=${shop.slug}`}
            prefetch={false}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('bundleOffer')}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function BagLine({
  line,
  merge,
  onRemoved,
  onError,
}: {
  line: CartLineView;
  merge: MergeReport | null;
  onRemoved: (name: string) => void;
  onError: (error: BagError | null) => void;
}) {
  const t = useTranslations('bag');
  const locale = useLocale();
  const { setQuantity, setSaved, remove } = useCart();
  const [pending, setPending] = useState(false);
  const name = line.product ? pick(line.product.name, locale) : null;
  const label = name?.value ?? t('unknownItem');
  const options = optionText(line.options);
  const blocked = line.issue === 'UNAVAILABLE' || line.issue === 'OUT_OF_STOCK';
  const merged = merge?.lines.find((m) => m.variantId === line.variantId);

  async function run(action: () => Promise<{ ok: boolean; error?: BagError }>) {
    setPending(true);
    onError(null);
    const result = await action();
    setPending(false);
    if (!result.ok && result.error) onError(result.error);
    return result.ok;
  }

  return (
    <li className="flex gap-4 border-b py-5 last:border-b-0">
      {line.product ? (
        <Link
          href={`/product/${line.product.slug}`}
          tabIndex={-1}
          aria-hidden
          className="shrink-0"
        >
          <ProductImage
            image={line.product.image}
            name=""
            sizes="112px"
            className={cn(
              'h-[120px] w-24 sm:h-[136px] sm:w-28',
              blocked && 'opacity-60',
            )}
          />
        </Link>
      ) : (
        <ProductImage
          image={null}
          name=""
          className="h-[120px] w-24 shrink-0 opacity-60 sm:h-[136px] sm:w-28"
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="flex min-w-0 flex-col gap-1">
            {line.product ? (
              <Link
                href={`/product/${line.product.slug}`}
                lang={name?.fallback ? name.lang : undefined}
                className="font-semibold hover:underline"
              >
                {label}
              </Link>
            ) : (
              <span className="font-semibold text-muted-foreground">
                {label}
              </span>
            )}
            {line.savedForLater && line.product ? (
              <span className="text-sm text-muted-foreground">
                {t('soldBy', { shop: line.product.shop.name })}
              </span>
            ) : null}
            <span className="text-sm text-muted-foreground">
              {options}
              {line.unitPrice ? (
                <>
                  {options ? ' · ' : ''}
                  {t('each', { price: formatPrice(line.unitPrice, locale) })}
                </>
              ) : null}
            </span>
          </div>
          {line.lineTotal && !blocked && !line.savedForLater ? (
            <strong className="tabular-nums">
              <bdi>{formatPrice(line.lineTotal, locale)}</bdi>
            </strong>
          ) : null}
        </div>

        {merged ? (
          <MergeTag outcome={merged.outcome} quantity={merged.quantity} />
        ) : null}
        <LineNotes line={line} />

        <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
          {!blocked && !line.savedForLater ? (
            <QuantityStepper
              value={Math.min(line.quantity, line.maxQuantity) || 1}
              max={line.maxQuantity}
              productName={label}
              disabled={pending}
              onChange={(quantity) =>
                void run(() => setQuantity(line.variantId, quantity))
              }
            />
          ) : null}
          {blocked && line.product ? (
            <Button asChild variant="outline" size="compact">
              <Link href={`/product/${line.product.slug}`}>
                {t('chooseAnother')}
              </Link>
            </Button>
          ) : null}
          {!blocked ? (
            <Button
              variant="link"
              className="h-11 px-0"
              disabled={pending}
              onClick={() =>
                void run(() => setSaved(line.variantId, !line.savedForLater))
              }
            >
              {line.savedForLater ? t('moveToBag') : t('saveForLater')}
            </Button>
          ) : null}
          <Button
            variant="link"
            className="h-11 px-0"
            disabled={pending}
            aria-label={t('removeItem', { name: label })}
            onClick={async () => {
              if (await run(() => remove(line.variantId))) onRemoved(label);
            }}
          >
            {t('remove')}
          </Button>
        </div>
      </div>
    </li>
  );
}

function LineNotes({ line }: { line: CartLineView }) {
  const t = useTranslations('bag.notes');
  const locale = useLocale();
  const notes: {
    tone: 'info' | 'warning' | 'error';
    text: string;
    icon: typeof Check;
  }[] = [];

  if (line.issue === 'UNAVAILABLE')
    notes.push({ tone: 'error', text: t('unavailable'), icon: X });
  if (line.issue === 'OUT_OF_STOCK')
    notes.push({ tone: 'error', text: t('outOfStock'), icon: X });
  if (line.issue === 'QUANTITY_REDUCED')
    notes.push({
      tone: 'warning',
      text: t('reduced', { count: line.maxQuantity }),
      icon: AlertCircle,
    });
  else if (line.fewLeft && !line.savedForLater && !line.issue)
    notes.push({
      tone: 'warning',
      text: t('fewLeft', { count: line.fewLeft }),
      icon: AlertCircle,
    });
  if (line.previousPrice && line.unitPrice) {
    const dropped = line.unitPrice.amountMinor < line.previousPrice.amountMinor;
    notes.push({
      tone: dropped ? 'info' : 'warning',
      text: t(dropped ? 'priceDropped' : 'priceRose', {
        price: formatPrice(line.previousPrice, locale),
      }),
      icon: dropped ? ArrowDown : AlertCircle,
    });
  }

  return notes.map(({ tone, text, icon: Icon }) => (
    <p
      key={text}
      className={cn(
        'flex w-fit items-start gap-2 rounded-md px-2.5 py-1.5 text-sm',
        tone === 'info' && 'bg-success-surface text-success',
        tone === 'warning' && 'bg-warning-surface text-warning',
        tone === 'error' && 'bg-destructive-surface text-destructive',
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      {text}
    </p>
  ));
}

function MergeTag({
  outcome,
  quantity,
}: {
  outcome: string;
  quantity: number;
}) {
  const t = useTranslations('bag.merge');
  if (outcome === 'UNAVAILABLE') return null;
  return (
    <span
      className={cn(
        'w-fit rounded-full px-2.5 py-1 text-xs font-semibold',
        outcome === 'ADDED'
          ? 'bg-success-surface text-success'
          : 'bg-warning-surface text-warning',
      )}
    >
      {outcome === 'ADDED'
        ? t('tagAdded')
        : outcome === 'COMBINED'
          ? t('tagCombined', { count: quantity })
          : t('tagLimited', { count: quantity })}
    </span>
  );
}

function MergeNotice({
  merge,
  onDismiss,
}: {
  merge: MergeReport;
  onDismiss: () => void;
}) {
  const t = useTranslations('bag.merge');
  const moved = merge.lines.filter((l) => l.outcome !== 'UNAVAILABLE').length;
  const unavailable = merge.lines.length - moved;
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl bg-success-surface px-4 py-3.5 text-success"
    >
      <Check aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="flex-1">
        <p className="font-semibold">{t('title')}</p>
        <p>
          {t('body', { count: moved })}
          {unavailable ? ` ${t('unavailable', { count: unavailable })}` : ''}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-10"
        aria-label={t('dismiss')}
        onClick={onDismiss}
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}

function EmptyBag({ guest }: { guest: boolean }) {
  const t = useTranslations('bag.empty');
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border bg-card px-6 py-12 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-muted">
        <ShoppingBag aria-hidden className="size-7 text-muted-foreground" />
      </span>
      <h2 className="text-xl font-semibold">{t('title')}</h2>
      <p className="max-w-sm text-muted-foreground">
        {guest ? t('bodyGuest') : t('body')}
      </p>
      <div className="flex w-full max-w-xs flex-col gap-2.5">
        <Button asChild>
          <Link href="/shop">{t('shop')}</Link>
        </Button>
        {guest ? (
          <Button asChild variant="outline">
            <Link href={{ pathname: '/sign-in', query: { next: '/cart' } }}>
              {t('signIn')}
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function BagFallback() {
  return (
    <div aria-hidden className="flex animate-pulse flex-col gap-6">
      <div className="h-9 w-48 rounded-md bg-muted" />
      <div className="flex flex-col gap-8 lg:flex-row">
        <div className="flex flex-1 flex-col gap-4">
          <div className="h-36 rounded-xl bg-muted" />
          <div className="h-36 rounded-xl bg-muted" />
        </div>
        <div className="h-72 rounded-xl bg-muted lg:w-[360px]" />
      </div>
    </div>
  );
}
