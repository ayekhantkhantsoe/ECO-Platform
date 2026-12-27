'use server';

import {
  DEFAULT_LOCALE,
  RETURN_REASONS,
  isLocale,
  type Locale,
  type ReturnView,
} from '@eco/shared';
import { refresh } from 'next/cache';

import { redirect } from '@/i18n/navigation';
import { apiAsUser, errorCode } from '@/lib/api-server';

// The API decides who may do what and when; these actions pass the form on.

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function formLocale(formData: FormData): Locale {
  const value = text(formData, 'locale');
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** Customer: ask to return items from one shop's part of an order. */
export async function requestReturn(formData: FormData): Promise<void> {
  const locale = formLocale(formData);
  const shopOrderId = text(formData, 'shopOrderId');
  if (!shopOrderId) return;
  const back = (error: string) =>
    redirect({
      href: `/account/returns/new/${shopOrderId}?error=${error}`,
      locale,
    });

  const reason = text(formData, 'reason');
  const note = text(formData, 'note');
  const items: { orderItemId: string; quantity: number }[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith('qty_') || typeof value !== 'string') continue;
    const quantity = Number.parseInt(value, 10);
    if (Number.isInteger(quantity) && quantity > 0) {
      items.push({ orderItemId: key.slice(4), quantity });
    }
  }
  if (!(RETURN_REASONS as readonly string[]).includes(reason)) {
    return back('reason');
  }
  if (items.length === 0) return back('items');
  if (note.length < 3) return back('note');

  let created: ReturnView;
  try {
    created = await apiAsUser<ReturnView>('/returns', {
      method: 'POST',
      body: JSON.stringify({ shopOrderId, reason, note, items }),
    });
  } catch (error) {
    const code = errorCode(error);
    if (code === 'WINDOW_CLOSED') return back('windowClosed');
    if (code === 'QUANTITY_UNAVAILABLE' || code === 'INVALID_ITEMS') {
      return back('quantity');
    }
    return back('failed');
  }
  redirect({ href: `/account/returns/${created.id}`, locale });
}

async function post(path: string, body: Record<string, string | boolean> = {}) {
  await apiAsUser(path, { method: 'POST', body: JSON.stringify(body) }).catch(
    (error: unknown) => {
      // Somebody else already moved it: the refreshed page shows the real state.
      if (errorCode(error) === 'INVALID_STATE') return;
      throw error;
    },
  );
  refresh();
}

export async function cancelReturn(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  if (id) await post(`/returns/${id}/cancel`);
}

export async function disputeReturn(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const note = text(formData, 'note');
  if (id && note.length >= 3) await post(`/returns/${id}/dispute`, { note });
}

export async function approveReturn(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const note = text(formData, 'note');
  if (id) await post(`/seller/returns/${id}/approve`, note ? { note } : {});
}

export async function rejectReturn(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const note = text(formData, 'note');
  if (id && note.length >= 3)
    await post(`/seller/returns/${id}/reject`, { note });
}

/** Seller: the items are back, so the refund goes out. */
export async function markReturnReceived(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const restock = formData.get('restock') === 'on';
  if (id) await post(`/seller/returns/${id}/received`, { restock });
}

export async function resolveReturn(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const decision = text(formData, 'decision');
  const note = text(formData, 'note');
  if (!id || note.length < 3) return;
  if (decision !== 'REFUND' && decision !== 'UPHOLD') return;
  await post(`/admin/returns/${id}/resolve`, { decision, note });
}
