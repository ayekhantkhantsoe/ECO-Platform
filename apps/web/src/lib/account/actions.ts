'use server';

import {
  DEFAULT_LOCALE,
  isLocale,
  type AddressIssue,
  type AddressIssueField,
  type Locale,
} from '@eco/shared';
import { refresh } from 'next/cache';

import { redirect } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { apiAsUser, errorCode } from '@/lib/api-server';

// The API validates everything again; these actions only translate form data and errors.

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function formLocale(formData: FormData): Locale {
  const value = text(formData, 'locale');
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export type ProfileFormState = {
  saved?: boolean;
  error?: 'nameRequired' | 'failed' | 'signedOut';
};

/** U1 — name, language and marketing consent. */
export async function updateProfile(
  _prev: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const fullName = text(formData, 'fullName');
  const language = text(formData, 'language');
  if (!fullName) return { error: 'nameRequired' };

  try {
    await apiAsUser('/users/me', {
      method: 'PATCH',
      body: JSON.stringify({
        fullName,
        marketingOptIn: formData.get('marketingOptIn') === 'on',
        ...(isLocale(language) ? { locale: language } : {}),
      }),
    });
  } catch (error) {
    return {
      error:
        error instanceof ApiError && error.status === 401
          ? 'signedOut'
          : 'failed',
    };
  }
  refresh();
  return { saved: true };
}

export type AddressFormState = {
  error?: 'limit' | 'failed' | 'signedOut';
  fieldErrors?: Partial<Record<AddressIssueField, AddressIssue['code']>>;
  /** What was typed, so a failed save keeps it. */
  values?: Record<string, string>;
};

const FIELDS = [
  'countryCode',
  'label',
  'recipient',
  'phone',
  'line1',
  'line2',
  'area',
  'city',
  'region',
  'postalCode',
  'landmark',
] as const;

/** U3/U4 — create (no id) or replace (id) an address, then back to the address book. */
export async function saveAddress(
  _prev: AddressFormState,
  formData: FormData,
): Promise<AddressFormState> {
  const id = text(formData, 'id');
  const values = Object.fromEntries(FIELDS.map((f) => [f, text(formData, f)]));
  const body = {
    ...Object.fromEntries(
      Object.entries(values).map(([k, v]) => [k, v || null]),
    ),
    recipient: values.recipient,
    phone: values.phone,
    countryCode: values.countryCode,
    isDefault: formData.get('isDefault') === 'on',
  };

  try {
    await apiAsUser(id ? `/users/me/addresses/${id}` : '/users/me/addresses', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      const issues = (error.body as { issues?: AddressIssue[] }).issues ?? [];
      return {
        values,
        fieldErrors: Object.fromEntries(issues.map((i) => [i.field, i.code])),
      };
    }
    if (errorCode(error) === 'ADDRESS_LIMIT') return { error: 'limit', values };
    if (error instanceof ApiError && error.status === 401)
      return { error: 'signedOut', values };
    return { error: 'failed', values };
  }

  redirect({
    href: {
      pathname: '/account/addresses',
      query: { saved: values.label || '1' },
    },
    locale: formLocale(formData),
  });
  return {};
}

export type AddressActionState = { error?: 'failed' };

export async function removeAddress(
  _prev: AddressActionState,
  formData: FormData,
): Promise<AddressActionState> {
  try {
    await apiAsUser(`/users/me/addresses/${text(formData, 'id')}`, {
      method: 'DELETE',
    });
  } catch {
    return { error: 'failed' };
  }
  refresh();
  return {};
}

export async function makeDefaultAddress(
  _prev: AddressActionState,
  formData: FormData,
): Promise<AddressActionState> {
  try {
    await apiAsUser(`/users/me/addresses/${text(formData, 'id')}/default`, {
      method: 'POST',
    });
  } catch {
    return { error: 'failed' };
  }
  refresh();
  return {};
}
