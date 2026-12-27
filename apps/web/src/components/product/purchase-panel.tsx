'use client';

import type { ProductDetail, VariantView } from '@eco/shared';
import { Check, Minus, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { useCart, type BagError } from '@/lib/cart/cart-provider';
import { formatPrice } from '@/lib/localized';
import { cn } from '@/lib/utils';

import { AddedToBag } from './added-to-bag';

type Selection = Record<string, string | undefined>;

/**
 * S2 purchase area: named option radios, quantity stepper, Add to bag, then the B2 drawer.
 * Sizes are never pre-selected for multi-size items (spec S2); a single value is.
 */
export function PurchasePanel({
  product,
  name,
}: {
  product: ProductDetail;
  name: string;
}) {
  const t = useTranslations('product');
  const locale = useLocale();
  const { add } = useCart();
  const groupRefs = useRef<Record<string, HTMLFieldSetElement | null>>({});

  const values = useMemo(() => optionValues(product), [product]);
  const [selection, setSelection] = useState<Selection>(() =>
    initialSelection(product, values),
  );
  const [quantity, setQuantity] = useState(1);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<BagError | null>(null);
  const [added, setAdded] = useState<{
    variant: VariantView;
    quantity: number;
  } | null>(null);

  const missing = product.optionNames.find((n) => !selection[n]);
  /** Known option names are translated; others ("material") show as stored. */
  const optionLabel = (name: string) =>
    name === 'size' || name === 'color' ? t(`options.${name}`) : name;
  const variant = missing
    ? undefined
    : findVariant(product.variants, selection);
  const soldOut = product.variants.every(
    (v) => v.stockStatus === 'OUT_OF_STOCK',
  );
  const maxQuantity = variant?.maxQuantity ?? 0;
  const price = (variant ?? cheapest(product.variants))?.price;
  const compareAt = variant?.compareAt;

  async function onAdd() {
    if (missing) {
      groupRefs.current[missing]?.querySelector('input')?.focus();
      return;
    }
    if (!variant || variant.stockStatus === 'OUT_OF_STOCK') return;
    setPending(true);
    setError(null);
    const result = await add(variant.id, quantity, variant.price.amountMinor);
    setPending(false);
    if (result.ok) setAdded({ variant, quantity });
    else setError(result.error);
  }

  return (
    <div className="flex flex-col gap-6">
      {price ? (
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span
            className={cn(
              'text-2xl font-semibold tabular-nums',
              compareAt && 'text-success',
            )}
          >
            {!variant && product.variants.length > 1 ? (
              <span className="text-base font-normal">{t('from')} </span>
            ) : null}
            <bdi>{formatPrice(price, locale)}</bdi>
          </span>
          {compareAt ? (
            <s className="text-muted-foreground tabular-nums">
              <span className="sr-only">{t('formerPrice')} </span>
              <bdi>{formatPrice(compareAt, locale)}</bdi>
            </s>
          ) : null}
          <span className="text-sm text-muted-foreground">
            {t('vatIncluded')}
          </span>
        </p>
      ) : null}

      {product.optionNames.map((optionName) => (
        <fieldset
          key={optionName}
          ref={(el) => {
            groupRefs.current[optionName] = el;
          }}
          className="flex flex-col gap-3 border-0 p-0"
        >
          <legend className="mb-3 font-semibold">
            {optionLabel(optionName)}
            {selection[optionName] ? (
              <span className="font-normal">
                : <bdi>{selection[optionName]}</bdi>
              </span>
            ) : null}
          </legend>
          <div className="flex flex-wrap gap-2">
            {values[optionName].map((value) => {
              const available = isAvailable(product.variants, {
                ...selection,
                [optionName]: value,
              });
              const checked = selection[optionName] === value;
              return (
                <label
                  key={value}
                  className={cn(
                    'relative inline-flex min-h-12 min-w-14 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-input bg-card px-3.5 font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring',
                    checked && 'border-2 border-foreground font-semibold',
                    !available && 'bg-muted text-muted-foreground line-through',
                  )}
                >
                  <input
                    type="radio"
                    name={optionName}
                    value={value}
                    checked={checked}
                    onChange={() => {
                      setSelection((s) => ({ ...s, [optionName]: value }));
                      setQuantity(1);
                      setError(null);
                    }}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                  {checked ? <Check aria-hidden className="size-4" /> : null}
                  {value}
                  {!available ? (
                    <span className="sr-only">, {t('unavailableOption')}</span>
                  ) : null}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}

      <StockLine variant={variant} selection={selection} soldOut={soldOut} />

      {variant && variant.stockStatus !== 'OUT_OF_STOCK' ? (
        <QuantityStepper
          value={quantity}
          max={maxQuantity}
          productName={name}
          onChange={setQuantity}
        />
      ) : null}

      <div className="flex flex-col gap-2">
        <Button
          onClick={onAdd}
          disabled={
            pending || soldOut || variant?.stockStatus === 'OUT_OF_STOCK'
          }
          className="w-full"
        >
          {pending
            ? t('adding')
            : soldOut
              ? t('soldOut')
              : missing
                ? t('choose', { option: optionLabel(missing).toLowerCase() })
                : t('addToBag')}
        </Button>
        {variant && variant.stockStatus !== 'OUT_OF_STOCK' ? (
          <Button asChild variant="outline" className="w-full">
            <Link
              href={`/account/conversations/new?variant=${variant.id}&qty=${quantity}`}
              prefetch={false}
            >
              {t('negotiate')}
            </Link>
          </Button>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {t(`errors.${error}`)}
          </p>
        ) : null}
      </div>

      {added ? (
        <AddedToBag
          open
          onOpenChange={(open) => !open && setAdded(null)}
          name={name}
          variant={added.variant}
          quantity={added.quantity}
        />
      ) : null}
    </div>
  );
}

function StockLine({
  variant,
  selection,
  soldOut,
}: {
  variant: VariantView | undefined;
  selection: Selection;
  soldOut: boolean;
}) {
  const t = useTranslations('product');
  if (soldOut)
    return <p className="text-muted-foreground">{t('stock.allSoldOut')}</p>;
  if (!variant) return null;
  const chosen = Object.values(selection).filter(Boolean).join(' / ');
  return (
    <p
      aria-live="polite"
      className={cn(
        'text-sm font-medium',
        variant.stockStatus === 'IN_STOCK' && 'text-success',
        variant.stockStatus === 'LOW_STOCK' && 'text-warning',
        variant.stockStatus === 'OUT_OF_STOCK' && 'text-muted-foreground',
      )}
    >
      {variant.stockStatus === 'OUT_OF_STOCK'
        ? t('stock.unavailableIn', { options: chosen })
        : variant.stockStatus === 'LOW_STOCK'
          ? t('stock.fewLeft', { count: variant.fewLeft ?? 0 })
          : t('stock.inStock')}
    </p>
  );
}

export function QuantityStepper({
  value,
  max,
  productName,
  onChange,
  disabled,
}: {
  value: number;
  max: number;
  productName: string;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('product.quantity');
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {t('label')}
      </label>
      <div className="inline-flex h-12 w-fit items-center rounded-md border border-input bg-card">
        <button
          type="button"
          aria-label={t('decrease', { name: productName })}
          disabled={disabled || value <= 1}
          onClick={() => onChange(value - 1)}
          className="flex size-12 items-center justify-center rounded-md disabled:opacity-40"
        >
          <Minus aria-hidden className="size-4" />
        </button>
        <input
          id={id}
          inputMode="numeric"
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/\D/g, ''));
            if (n >= 1) onChange(Math.min(n, max));
          }}
          aria-describedby={`${id}-max`}
          className="w-12 bg-transparent text-center font-semibold tabular-nums outline-none"
        />
        <button
          type="button"
          aria-label={t('increase', { name: productName })}
          disabled={disabled || value >= max}
          onClick={() => onChange(value + 1)}
          className="flex size-12 items-center justify-center rounded-md disabled:opacity-40"
        >
          <Plus aria-hidden className="size-4" />
        </button>
      </div>
      <span id={`${id}-max`} className="sr-only">
        {t('max', { max })}
      </span>
    </div>
  );
}

// ── option helpers ──────────────────────────────────────────────────

function optionValues(product: ProductDetail): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const name of product.optionNames) {
    result[name] = [
      ...new Set(product.variants.map((v) => v.options[name]).filter(Boolean)),
    ];
  }
  return result;
}

function initialSelection(
  product: ProductDetail,
  values: Record<string, string[]>,
): Selection {
  const selection: Selection = {};
  for (const name of product.optionNames) {
    if (values[name].length === 1) selection[name] = values[name][0];
    // Colour: start on the first one that's in stock. Size is always the customer's choice.
    else if (name === 'color') {
      selection[name] =
        product.variants.find((v) => v.stockStatus !== 'OUT_OF_STOCK')?.options
          .color ?? values[name][0];
    }
  }
  return selection;
}

function findVariant(variants: VariantView[], selection: Selection) {
  return variants.find((v) =>
    Object.entries(selection).every(
      ([k, value]) => !value || v.options[k] === value,
    ),
  );
}

/** Could this combination be bought? Unselected options match anything. */
function isAvailable(variants: VariantView[], selection: Selection) {
  return variants.some(
    (v) =>
      v.stockStatus !== 'OUT_OF_STOCK' &&
      Object.entries(selection).every(
        ([k, value]) => !value || v.options[k] === value,
      ),
  );
}

function cheapest(variants: VariantView[]) {
  return variants.reduce<VariantView | undefined>(
    (best, v) =>
      !best || v.price.amountMinor < best.price.amountMinor ? v : best,
    undefined,
  );
}
