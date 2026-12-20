'use client';

import {
  MAX_VARIANTS,
  type SellerProductDetail,
  type SellerProductStatus,
} from '@eco/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import {
  saveProduct,
  type ProductFormState,
} from '@/lib/seller/product-actions';

const inputClass =
  'h-12 w-full rounded-md border border-input bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring';
const STATUSES: SellerProductStatus[] = ['DRAFT', 'ACTIVE', 'ARCHIVED'];

export type CategoryOption = { id: string; label: string };

type Row = {
  key: string;
  variant: SellerProductDetail['variants'][number] | null;
};

let counter = 0;
const nextKey = () => `n${++counter}`;

/** Create or edit one product: details, status and its variants (price, stock, options). */
export function ProductForm({
  categories,
  product,
}: {
  categories: CategoryOption[];
  product: SellerProductDetail | null;
}) {
  const t = useTranslations('account.shop.form');
  const locale = useLocale();
  const [state, action, pending] = useActionState<ProductFormState, FormData>(
    saveProduct,
    {},
  );
  const [rows, setRows] = useState<Row[]>(() =>
    product && product.variants.length > 0
      ? product.variants.map((variant) => ({ key: variant.id, variant }))
      : [{ key: nextKey(), variant: null }],
  );

  return (
    <form action={action} className="flex flex-col gap-8">
      <input type="hidden" name="locale" value={locale} />
      {product ? (
        <input type="hidden" name="productId" value={product.id} />
      ) : null}

      {state.error ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}
      {state.saved ? (
        <FormMessage tone="success">{t('saved')}</FormMessage>
      ) : null}

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">{t('details')}</legend>
        <Field label={t('nameEn')}>
          <input
            name="nameEn"
            required
            minLength={2}
            maxLength={120}
            defaultValue={product?.name.en ?? ''}
            className={inputClass}
          />
        </Field>
        <Field label={t('nameAr')} hint={t('arHint')}>
          <input
            name="nameAr"
            dir="rtl"
            maxLength={120}
            defaultValue={product?.name.ar ?? ''}
            className={inputClass}
          />
        </Field>
        <Field label={t('descriptionEn')}>
          <textarea
            name="descriptionEn"
            rows={4}
            maxLength={5000}
            defaultValue={product?.description.en ?? ''}
            className={`${inputClass} h-auto py-3`}
          />
        </Field>
        <Field label={t('descriptionAr')}>
          <textarea
            name="descriptionAr"
            dir="rtl"
            rows={4}
            maxLength={5000}
            defaultValue={product?.description.ar ?? ''}
            className={`${inputClass} h-auto py-3`}
          />
        </Field>
        <Field label={t('category')}>
          <select
            name="categoryId"
            required
            defaultValue={product?.categoryId ?? ''}
            className={inputClass}
          >
            <option value="" disabled>
              {t('chooseCategory')}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('brand')} hint={t('brandHint')}>
          <input
            name="brand"
            maxLength={60}
            defaultValue={product?.brand ?? ''}
            className={inputClass}
          />
        </Field>
        <Field label={t('status')} hint={t('statusHint')}>
          <select
            name="status"
            defaultValue={product?.status ?? 'DRAFT'}
            className={inputClass}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`statuses.${s}`)}
              </option>
            ))}
          </select>
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">{t('variants')}</legend>
        <p className="text-sm text-muted-foreground">{t('variantsHint')}</p>

        {rows.map((row, index) => {
          const v = row.variant;
          const names = Object.keys(v?.options ?? {});
          const k = row.key;
          return (
            <div
              key={row.key}
              className="flex flex-col gap-3 rounded-lg border bg-card p-4"
            >
              <input type="hidden" name="variantKeys" value={k} />
              {v ? (
                <input type="hidden" name={`v${k}-id`} value={v.id} />
              ) : null}
              <div className="flex items-center justify-between">
                <p className="font-semibold">
                  {t('variantN', { n: index + 1 })}
                </p>
                {rows.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    aria-label={t('removeVariant')}
                    onClick={() =>
                      setRows((r) => r.filter((x) => x.key !== row.key))
                    }
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </Button>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1].map((slot) => (
                  <div key={slot} className="grid grid-cols-2 gap-2">
                    <Field label={t('optionName')}>
                      <input
                        name={`v${k}-optName${slot}`}
                        maxLength={30}
                        placeholder={slot === 0 ? t('optionNameExample') : ''}
                        defaultValue={names[slot] ?? ''}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('optionValue')}>
                      <input
                        name={`v${k}-optValue${slot}`}
                        maxLength={30}
                        placeholder={slot === 0 ? t('optionValueExample') : ''}
                        defaultValue={
                          names[slot] ? (v?.options[names[slot]] ?? '') : ''
                        }
                        className={inputClass}
                      />
                    </Field>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <Field label={t('price')}>
                  <input
                    name={`v${k}-price`}
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    defaultValue={v ? (v.priceMinor / 100).toFixed(2) : ''}
                    className={inputClass}
                  />
                </Field>
                <Field label={t('compareAt')} hint={t('compareAtHint')}>
                  <input
                    name={`v${k}-compareAt`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue={
                      v?.compareAtMinor
                        ? (v.compareAtMinor / 100).toFixed(2)
                        : ''
                    }
                    className={inputClass}
                  />
                </Field>
                <Field label={t('stock')}>
                  <input
                    name={`v${k}-stock`}
                    type="number"
                    required
                    min="0"
                    step="1"
                    defaultValue={v?.stock ?? 0}
                    className={inputClass}
                  />
                </Field>
                <Field label={t('sku')} hint={t('skuHint')}>
                  <input
                    name={`v${k}-sku`}
                    maxLength={40}
                    defaultValue={v?.sku ?? ''}
                    className={inputClass}
                  />
                </Field>
              </div>
            </div>
          );
        })}

        {rows.length < MAX_VARIANTS ? (
          <div>
            <Button
              type="button"
              variant="outline"
              size="compact"
              onClick={() =>
                setRows((r) => [...r, { key: nextKey(), variant: null }])
              }
            >
              <Plus aria-hidden className="size-4" />
              {t('addVariant')}
            </Button>
          </div>
        ) : null}
      </fieldset>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? t('saving') : t('save')}
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint ? (
        <span className="text-sm text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}
