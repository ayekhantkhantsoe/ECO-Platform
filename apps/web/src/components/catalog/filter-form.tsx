'use client';

import type { Facets } from '@eco/shared';
import { useTranslations } from 'next-intl';
import Form from 'next/form';
import { useRef, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import type { CatalogParams } from '@/lib/catalog-api';
import { cn } from '@/lib/utils';

type Props = {
  /** Full path including the locale, e.g. "/en/search". */
  action: string;
  facets: Facets;
  params: CatalogParams;
  /** Desktop sidebar applies each change at once; the mobile sheet waits for "Show results". */
  autoApply: boolean;
  footer?: ReactNode;
  /** Called as the form submits (the sheet closes itself). */
  onSubmitted?: () => void;
};

/**
 * C1 sidebar / C2 sheet. A plain GET form (next/form navigates client-side), so filters live
 * in the URL, can be shared, and work before JavaScript loads.
 */
export function FilterForm({
  action,
  facets,
  params,
  autoApply,
  footer,
  onSubmitted,
}: Props) {
  const t = useTranslations('catalog.filters');
  const form = useRef<HTMLFormElement>(null);

  const values = (list: { value: string }[], selected: string[]) => [
    ...list.map((f) => f.value),
    ...selected.filter((s) => !list.some((f) => f.value === s)),
  ];
  const count = (list: { value: string; count: number }[], value: string) =>
    list.find((f) => f.value === value)?.count;

  return (
    <Form
      ref={form}
      action={action}
      scroll={false}
      onSubmit={() => onSubmitted?.()}
      onChange={(event) => {
        const target: EventTarget = event.target;
        if (
          autoApply &&
          target instanceof HTMLInputElement &&
          target.type === 'checkbox'
        ) {
          form.current?.requestSubmit();
        }
      }}
      className="flex flex-col"
    >
      {params.q ? <input type="hidden" name="q" value={params.q} /> : null}
      {params.sort && params.sort !== 'relevance' ? (
        <input type="hidden" name="sort" value={params.sort} />
      ) : null}

      <Group legend={t('price')}>
        <div className="flex items-end gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t('min')}
            <input
              name="min"
              inputMode="decimal"
              defaultValue={params.min}
              placeholder={
                facets.price
                  ? String(Math.floor(facets.price.min.amountMinor / 100))
                  : undefined
              }
              className="h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-foreground"
            />
          </label>
          <span aria-hidden className="pb-3">
            –
          </span>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t('max')}
            <input
              name="max"
              inputMode="decimal"
              defaultValue={params.max}
              placeholder={
                facets.price
                  ? String(Math.ceil(facets.price.max.amountMinor / 100))
                  : undefined
              }
              className="h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-foreground"
            />
          </label>
        </div>
        {autoApply ? (
          <Button
            type="submit"
            variant="outline"
            size="compact"
            className="mt-1 self-start"
          >
            {t('apply')}
          </Button>
        ) : null}
      </Group>

      {facets.sizes.length || params.size.length ? (
        <Group legend={t('size')}>
          <div className="flex flex-wrap gap-2">
            {values(facets.sizes, params.size).map((value) => (
              <Tile
                key={value}
                name="size"
                value={value}
                checked={params.size.includes(value)}
              />
            ))}
          </div>
        </Group>
      ) : null}

      {facets.colors.length || params.color.length ? (
        <Group legend={t('color')}>
          <div className="flex flex-wrap gap-2">
            {values(facets.colors, params.color).map((value) => (
              <Tile
                key={value}
                name="color"
                value={value}
                checked={params.color.includes(value)}
              />
            ))}
          </div>
        </Group>
      ) : null}

      {facets.brands.length || params.brand.length ? (
        <Group legend={t('brand')}>
          {values(facets.brands, params.brand).map((value) => (
            <Check
              key={value}
              name="brand"
              value={value}
              checked={params.brand.includes(value)}
              count={count(facets.brands, value)}
            >
              {value}
            </Check>
          ))}
        </Group>
      ) : null}

      <Group legend={t('availability')} last>
        <Check name="stock" value="1" checked={params.inStock}>
          {t('inStock')}
        </Check>
      </Group>

      {footer}
    </Form>
  );
}

function Group({
  legend,
  children,
  last,
}: {
  legend: string;
  children: ReactNode;
  last?: boolean;
}) {
  return (
    <fieldset
      className={cn(
        'mb-5 flex flex-col gap-2 border-0 p-0',
        !last && 'border-b pb-5',
      )}
    >
      <legend className="mb-3 font-semibold">{legend}</legend>
      {children}
    </fieldset>
  );
}

/** Size/colour tile: a real checkbox (keyboard + screen readers) styled as a button. */
function Tile({
  name,
  value,
  checked,
}: {
  name: string;
  value: string;
  checked: boolean;
}) {
  return (
    <label className="relative inline-flex min-h-11 min-w-12 cursor-pointer items-center justify-center rounded-md border border-input bg-card px-3 text-sm font-medium has-checked:border-2 has-checked:border-foreground has-checked:font-semibold has-focus-visible:ring-2 has-focus-visible:ring-ring">
      <input
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={checked}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
      {value}
    </label>
  );
}

function Check({
  name,
  value,
  checked,
  count,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  count?: number;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={checked}
        className="size-5 accent-[var(--primary)]"
      />
      <span className="flex-1">{children}</span>
      {count !== undefined ? (
        <span className="text-sm text-muted-foreground tabular-nums">
          {count}
        </span>
      ) : null}
    </label>
  );
}
