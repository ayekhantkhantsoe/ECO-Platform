'use server';

import { refresh } from 'next/cache';

import { apiAsUser, errorCode } from '@/lib/api-server';

// The API checks the role and the rules again; these actions only pass the form on.

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

async function post(path: string, body: Record<string, string> = {}) {
  await apiAsUser(path, { method: 'POST', body: JSON.stringify(body) }).catch(
    (error: unknown) => {
      // Someone else already changed it: the refreshed list shows the current state.
      if (errorCode(error) === 'INVALID_STATE') return;
      throw error;
    },
  );
  refresh();
}

export async function hideProduct(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const reason = text(formData, 'reason');
  if (!id || reason.length < 3) return;
  await post(`/admin/products/${id}/hide`, { reason });
}

export async function restoreProduct(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  if (id) await post(`/admin/products/${id}/restore`);
}

export async function suspendShop(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const reason = text(formData, 'reason');
  if (!id || reason.length < 3) return;
  await post(`/admin/shops/${id}/suspend`, { reason });
}

export async function reactivateShop(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  if (id) await post(`/admin/shops/${id}/reactivate`);
}
