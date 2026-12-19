import 'server-only';

import type { AddressField } from '@eco/shared';

import { ApiError } from '@/lib/api-client';
import { apiAsUser } from '@/lib/api-server';

export type Profile = {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  locale: string;
  marketingOptIn: boolean;
  role: 'CUSTOMER' | 'SELLER' | 'STAFF' | 'ADMIN';
};

export type SavedAddress = {
  id: string;
  countryCode: string;
  label: string | null;
  recipient: string;
  phone: string;
  isDefault: boolean;
} & Record<AddressField, string | null>;

export function getProfile(): Promise<Profile> {
  return apiAsUser<Profile>('/users/me');
}

export function getAddresses(): Promise<SavedAddress[]> {
  return apiAsUser<SavedAddress[]>('/users/me/addresses');
}

export async function getAddress(id: string): Promise<SavedAddress | null> {
  // There's no single-address endpoint; the list is at most 10 rows.
  try {
    return (await getAddresses()).find((a) => a.id === id) ?? null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
