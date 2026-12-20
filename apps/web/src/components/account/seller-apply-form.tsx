'use client';

import {
  SELLER_SAMPLES_MAX,
  SELLER_SAMPLES_MIN,
  type SellerApplicationView,
} from '@eco/shared';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { applyToSell, type ApplyState } from '@/lib/seller/actions';

const inputClass =
  'h-12 w-full rounded-md border border-input bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring';

export type CategoryOption = { id: string; label: string };

/** Seller application form: the shop, what it will sell, and the rules it agrees to. */
export function SellerApplyForm({
  categories,
  previous,
}: {
  categories: CategoryOption[];
  /** A rejected application the applicant is fixing and sending again. */
  previous: SellerApplicationView | null;
}) {
  const t = useTranslations('account.sell');
  const [state, action, pending] = useActionState<ApplyState, FormData>(
    applyToSell,
    {},
  );
  const v = state.values;
  const text = (name: string, fallback = '') =>
    (typeof v?.[name] === 'string' ? (v[name] as string) : undefined) ??
    fallback;
  const chosen = new Set(
    Array.isArray(v?.categoryIds)
      ? v.categoryIds
      : (previous?.categoryIds ?? []),
  );

  return (
    <form action={action} className="flex flex-col gap-8">
      {state.error ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">
          {t('shopSection')}
        </legend>
        <Field label={t('shopName')}>
          <input
            name="shopName"
            required
            minLength={2}
            maxLength={60}
            defaultValue={text('shopName', previous?.shop.name)}
            className={inputClass}
          />
        </Field>
        <Field label={t('phone')} hint={t('phoneHint')}>
          <input
            name="phone"
            type="tel"
            required
            defaultValue={text('phone', previous?.phone)}
            className={inputClass}
          />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">{t('businessType')}</legend>
          {(['INDIVIDUAL', 'COMPANY'] as const).map((type) => (
            <label key={type} className="flex items-center gap-3 text-base">
              <input
                type="radio"
                name="businessType"
                value={type}
                required
                defaultChecked={
                  text(
                    'businessType',
                    previous?.businessType ?? 'INDIVIDUAL',
                  ) === type
                }
                className="size-5"
              />
              {t(`businessTypes.${type}`)}
            </label>
          ))}
        </fieldset>
        <Field label={t('license')} hint={t('licenseHint')}>
          <input
            name="licenseNumber"
            minLength={3}
            maxLength={60}
            defaultValue={text('licenseNumber', previous?.licenseNumber ?? '')}
            className={inputClass}
          />
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-lg font-semibold">
          {t('categoriesSection')}
        </legend>
        <p className="text-sm text-muted-foreground">{t('categoriesHint')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {categories.map((c) => (
            <label key={c.id} className="flex items-center gap-3 text-base">
              <input
                type="checkbox"
                name="categoryIds"
                value={c.id}
                defaultChecked={chosen.has(c.id)}
                className="size-5"
              />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">
          {t('samplesSection')}
        </legend>
        <p className="text-sm text-muted-foreground">
          {t('samplesHint', { min: SELLER_SAMPLES_MIN })}
        </p>
        {Array.from({ length: SELLER_SAMPLES_MAX }, (_, i) => {
          const sample = previous?.samples[i];
          return (
            <div
              key={i}
              className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-[2fr_1fr]"
            >
              <Field label={t('sampleName', { n: i + 1 })}>
                <input
                  name={`sampleName${i}`}
                  required={i < SELLER_SAMPLES_MIN}
                  maxLength={100}
                  defaultValue={text(`sampleName${i}`, sample?.name)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('samplePrice')}>
                <input
                  name={`samplePrice${i}`}
                  type="number"
                  min="0.01"
                  step="0.01"
                  defaultValue={text(
                    `samplePrice${i}`,
                    sample?.priceAed?.toString() ?? '',
                  )}
                  className={inputClass}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label={t('sampleDescription')}>
                  <input
                    name={`sampleDescription${i}`}
                    maxLength={500}
                    defaultValue={text(
                      `sampleDescription${i}`,
                      sample?.description ?? '',
                    )}
                    className={inputClass}
                  />
                </Field>
              </div>
            </div>
          );
        })}
      </fieldset>

      <label className="flex items-start gap-3 text-base">
        <input
          type="checkbox"
          name="acceptedTerms"
          required
          className="mt-1 size-5"
        />
        <span>{t('terms')}</span>
      </label>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? t('submitting') : t('submit')}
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
