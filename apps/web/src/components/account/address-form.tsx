'use client';

import {
  addressFormat,
  COUNTRY_CODES,
  DELIVERY_COUNTRIES,
  isDeliveryCountry,
  type AddressField,
  type AddressIssueField,
} from '@eco/shared';
import { AlertCircle, Info } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState, useId, useMemo, useState } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { LocaleField } from '@/components/auth/locale-field';
import { Button } from '@/components/ui/button';
import { saveAddress, type AddressFormState } from '@/lib/account/actions';
import type { SavedAddress } from '@/lib/account/data';
import { countryName } from '@/lib/localized';
import { cn } from '@/lib/utils';

const LABEL_PRESETS = ['home', 'work'] as const;
const AUTOCOMPLETE: Partial<Record<AddressField, string>> = {
  line1: 'address-line1',
  line2: 'address-line2',
  area: 'address-level3',
  city: 'address-level2',
  region: 'address-level1',
  postalCode: 'postal-code',
};

type Values = Record<string, string>;

/**
 * U3/U4 — fields, labels and required marks follow the chosen country (ADDRESS_FORMATS in
 * packages/shared, the same table the API validates with). Changing country keeps what
 * still applies; fields the new country doesn't use are hidden, not sent.
 */
export function AddressForm({
  address,
  defaults,
}: {
  address?: SavedAddress;
  /** Pre-fill for a new address (name and phone from the profile). */
  defaults?: { recipient?: string; phone?: string };
}) {
  const t = useTranslations('address');
  const locale = useLocale();
  const [state, action, pending] = useActionState<AddressFormState, FormData>(
    saveAddress,
    {},
  );

  const initial: Values = {
    countryCode: address?.countryCode ?? DELIVERY_COUNTRIES[0],
    recipient: address?.recipient ?? defaults?.recipient ?? '',
    phone: address?.phone ?? defaults?.phone ?? '',
    line1: address?.line1 ?? '',
    line2: address?.line2 ?? '',
    area: address?.area ?? '',
    city: address?.city ?? '',
    region: address?.region ?? '',
    postalCode: address?.postalCode ?? '',
    landmark: address?.landmark ?? '',
    label: address?.label ?? t('labelPresets.home'),
  };
  const [values, setValues] = useState<Values>(() => ({
    ...initial,
    ...state.values,
  }));
  const set = (name: string, value: string) =>
    setValues((v) => ({ ...v, [name]: value }));

  const format = addressFormat(values.countryCode);
  const countries = useMemo(() => {
    const byName = [...COUNTRY_CODES]
      .filter((c) => !DELIVERY_COUNTRIES.includes(c))
      .map((code) => ({ code, name: countryName(code, locale) }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
    return [
      ...DELIVERY_COUNTRIES.map((code) => ({
        code,
        name: countryName(code, locale),
      })),
      ...byName,
    ];
  }, [locale]);

  const errors = state.fieldErrors ?? {};
  const errorCount = Object.keys(errors).length;
  const presetLabel = LABEL_PRESETS.find(
    (p) =>
      t(`labelPresets.${p}`) === values.label ||
      p === values.label.toLowerCase(),
  );
  const [customLabel, setCustomLabel] = useState(
    Boolean(values.label) && !presetLabel,
  );

  const fieldLabel = (field: AddressField) =>
    t(`labels.${format.labels[field]}`);
  /** Label for any field the API may report, including ones this country's form hides. */
  const issueLabel = (field: AddressIssueField | 'label') => {
    if (field === 'recipient' || field === 'phone' || field === 'countryCode')
      return t(`labels.${field}`);
    if (field in format.labels) return fieldLabel(field as AddressField);
    return t('labels.customLabel');
  };

  return (
    <form action={action} noValidate className="flex max-w-xl flex-col gap-5">
      <LocaleField />
      {address ? <input type="hidden" name="id" value={address.id} /> : null}

      {errorCount ? (
        <div
          role="alert"
          className="flex flex-col gap-1.5 rounded-lg border-2 border-destructive bg-destructive-surface px-4 py-3"
        >
          <strong className="text-destructive">
            {t('errorSummary', { count: errorCount })}
          </strong>
          <ul className="flex flex-col gap-1">
            {(Object.keys(errors) as (AddressIssueField | 'label')[]).map(
              (field) => (
                <li key={field}>
                  <a
                    href={`#address-${field}`}
                    className="text-sm text-destructive underline underline-offset-2"
                  >
                    {issueLabel(field)}
                  </a>
                </li>
              ),
            )}
          </ul>
        </div>
      ) : null}
      {state.error ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}

      <label
        className="flex flex-col gap-1.5 text-sm font-medium"
        htmlFor="address-countryCode"
      >
        {t('labels.countryCode')}
        <select
          id="address-countryCode"
          name="countryCode"
          autoComplete="country"
          value={values.countryCode}
          onChange={(e) => set('countryCode', e.target.value)}
          className="h-12 rounded-md border border-input bg-card px-4 text-base font-normal"
        >
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>

      {!isDeliveryCountry(values.countryCode) ? (
        <p className="flex items-start gap-2.5 rounded-lg bg-muted px-4 py-3 text-sm">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t('noDelivery', {
            country: countryName(values.countryCode, locale),
          })}
        </p>
      ) : null}

      <Field
        name="recipient"
        label={t('labels.recipient')}
        value={values.recipient}
        onChange={set}
        autoComplete="name"
        error={errors.recipient && t('errors.required')}
      />
      <Field
        name="phone"
        label={t('labels.phone')}
        value={values.phone}
        onChange={set}
        type="tel"
        autoComplete="tel"
        hint={t('phoneHint')}
        error={
          errors.phone &&
          t(errors.phone === 'required' ? 'errors.required' : 'errors.phone')
        }
      />

      {format.fields.map((field) => {
        const required = format.required.includes(field);
        const error = errors[field]
          ? field === 'postalCode' &&
            errors[field] === 'invalid' &&
            format.postalCode
            ? t('errors.postalCode', { example: format.postalCode.example })
            : t(
                errors[field] === 'required'
                  ? 'errors.required'
                  : 'errors.invalid',
              )
          : undefined;

        if (field === 'region' && format.regions) {
          return (
            <SelectField
              key={`${values.countryCode}-${field}`}
              name={field}
              label={fieldLabel(field)}
              value={values.region}
              options={format.regions}
              placeholder={t('choose')}
              onChange={set}
              error={error}
            />
          );
        }
        return (
          <Field
            key={field}
            name={field}
            label={fieldLabel(field)}
            optional={!required}
            optionalText={t('optional')}
            value={values[field]}
            onChange={set}
            autoComplete={AUTOCOMPLETE[field]}
            uppercase={field === 'postalCode' && format.postalCode?.uppercase}
            error={error}
          />
        );
      })}

      {format.note ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Info aria-hidden className="size-4" />
          {t(`notes.${format.note}`)}
        </p>
      ) : null}

      <fieldset className="flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-sm font-medium">{t('saveAs')}</legend>
        <div className="flex flex-wrap gap-2">
          {LABEL_PRESETS.map((preset) => {
            const value = t(`labelPresets.${preset}`);
            const checked = !customLabel && values.label === value;
            return (
              <label
                key={preset}
                className={cn(
                  'relative inline-flex h-11 cursor-pointer items-center rounded-full border border-input bg-card px-4 text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring',
                  checked && 'border-2 border-foreground font-semibold',
                )}
              >
                <input
                  type="radio"
                  name="labelChoice"
                  checked={checked}
                  onChange={() => {
                    setCustomLabel(false);
                    set('label', value);
                  }}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
                {value}
              </label>
            );
          })}
          <label
            className={cn(
              'relative inline-flex h-11 cursor-pointer items-center rounded-full border border-input bg-card px-4 text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring',
              customLabel && 'border-2 border-foreground font-semibold',
            )}
          >
            <input
              type="radio"
              name="labelChoice"
              checked={customLabel}
              onChange={() => {
                setCustomLabel(true);
                set('label', '');
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {t('labelPresets.other')}
          </label>
        </div>
        {customLabel ? (
          <Field
            name="label"
            label={t('labels.customLabel')}
            value={values.label}
            onChange={set}
            maxLength={40}
          />
        ) : (
          <input type="hidden" name="label" value={values.label} />
        )}
      </fieldset>

      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          name="isDefault"
          defaultChecked={address?.isDefault ?? false}
          disabled={address?.isDefault}
          className="size-5 accent-[var(--primary)]"
        />
        {address?.isDefault ? t('isDefaultAlready') : t('makeDefault')}
      </label>
      {address?.isDefault ? (
        <input type="hidden" name="isDefault" value="on" />
      ) : null}

      <div>
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? t('saving') : t('save')}
        </Button>
      </div>
    </form>
  );
}

const inputClass =
  'h-12 w-full rounded-md border border-input bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-2 aria-invalid:border-destructive';

function Field({
  name,
  label,
  value,
  onChange,
  error,
  hint,
  optional,
  optionalText,
  uppercase,
  ...input
}: {
  name: string;
  label: string;
  value: string;
  onChange: (name: string, value: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  optionalText?: string;
  uppercase?: boolean;
  type?: string;
  autoComplete?: string;
  maxLength?: number;
}) {
  const id = `address-${name}`;
  const hintId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {optional ? (
          <span className="font-normal text-muted-foreground">
            {' '}
            {optionalText}
          </span>
        ) : null}
      </label>
      <input
        id={id}
        name={name}
        value={value}
        onChange={(e) => onChange(name, e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [error ? `${id}-error` : '', hint ? hintId : ''].join(' ').trim() ||
          undefined
        }
        className={cn(inputClass, uppercase && 'uppercase')}
        {...input}
      />
      {error ? (
        <p
          id={`${id}-error`}
          className="flex items-start gap-1.5 text-sm text-destructive"
        >
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function SelectField({
  name,
  label,
  value,
  options,
  placeholder,
  onChange,
  error,
}: {
  name: string;
  label: string;
  value: string;
  options: readonly string[];
  placeholder: string;
  onChange: (name: string, value: string) => void;
  error?: string;
}) {
  const id = `address-${name}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        name={name}
        value={options.includes(value) ? value : ''}
        onChange={(e) => onChange(name, e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={inputClass}
      >
        <option value="" disabled>
          {placeholder}
        </option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      {error ? (
        <p
          id={`${id}-error`}
          className="flex items-start gap-1.5 text-sm text-destructive"
        >
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
