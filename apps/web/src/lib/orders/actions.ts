'use server';

import { DEFAULT_LOCALE, isLocale, type Locale } from '@eco/shared';
import { refresh } from 'next/cache';
import { redirect as redirectOut } from 'next/navigation';

import { redirect } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { apiAsUser, errorCode } from '@/lib/api-server';

// The API decides everything (totals, stock, who may do what); these actions pass the form on.

export type PlaceOrderState = {
  error?:
    | 'cartChanged'
    | 'priceChanged'
    | 'notDeliverable'
    | 'empty'
    | 'noAddress'
    | 'failed'
    | 'signedOut';
};

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function formLocale(formData: FormData): Locale {
  const value = text(formData, 'locale');
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** "Place order": creates the order, then goes on to payment. */
export async function placeOrder(
  _prev: PlaceOrderState,
  formData: FormData,
): Promise<PlaceOrderState> {
  const addressId = text(formData, 'addressId');
  if (!addressId) return { error: 'noAddress' };

  let orderId: string;
  try {
    const placed = await apiAsUser<{ orderId: string }>('/checkout', {
      method: 'POST',
      body: JSON.stringify({
        addressId,
        idempotencyKey: text(formData, 'idempotencyKey'),
        expectedTotalMinor: Number(text(formData, 'expectedTotalMinor')),
      }),
    });
    orderId = placed.orderId;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return { error: 'signedOut' };
    }
    const code = errorCode(error);
    // Show the page again with what the server now says.
    refresh();
    if (code === 'PRICE_CHANGED') return { error: 'priceChanged' };
    if (code === 'CART_CHANGED') return { error: 'cartChanged' };
    if (code === 'NOT_DELIVERABLE') return { error: 'notDeliverable' };
    if (code === 'EMPTY_CART') return { error: 'empty' };
    return { error: 'failed' };
  }
  redirect({
    href: `/checkout/pay/${orderId}`,
    locale: formLocale(formData),
  });
  return {};
}

/** Development payment stand-in: marks the order paid, then shows it. */
export async function payTest(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  if (!id) return;
  let paid = true;
  await apiAsUser(`/orders/${id}/test-pay`, {
    method: 'POST',
    body: '{}',
  }).catch((error: unknown) => {
    paid = false;
    ignoreWrongState(error);
  });
  redirect({
    href: paid ? `/account/orders/${id}?paid=1` : `/account/orders/${id}`,
    locale: formLocale(formData),
  });
}

/** Card payment: send the customer to Stripe's hosted page; a webhook marks the order paid. */
export async function payWithCard(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  if (!id) return;
  const locale = formLocale(formData);
  let url: string | undefined;
  let failed = false;
  try {
    ({ url } = await apiAsUser<{ url: string }>(
      `/orders/${id}/checkout-session`,
      { method: 'POST', body: JSON.stringify({ locale }) },
    ));
  } catch (error) {
    if (['INVALID_STATE', 'EXPIRED'].includes(errorCode(error) ?? '')) {
      redirect({ href: `/account/orders/${id}`, locale });
    }
    failed = true;
  }
  if (failed || !url) {
    redirect({ href: `/checkout/pay/${id}?error=card`, locale });
  } else {
    redirectOut(url);
  }
}

export async function cancelOrder(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  if (!id) return;
  await apiAsUser(`/orders/${id}/cancel`, { method: 'POST', body: '{}' }).catch(
    ignoreWrongState,
  );
  redirect({ href: `/account/orders/${id}`, locale: formLocale(formData) });
}

/** Seller: packing → shipped → delivered. */
export async function advanceShopOrder(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  if (!id) return;
  await apiAsUser(`/seller/orders/${id}/advance`, {
    method: 'POST',
    body: '{}',
  }).catch(ignoreWrongState);
  refresh();
}

/** Seller: cancel an order that has not shipped; the customer is refunded in full. */
export async function cancelShopOrder(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const reason = text(formData, 'reason');
  if (!id || reason.length < 3) return;
  await apiAsUser(`/seller/orders/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  }).catch(ignoreWrongState);
  refresh();
}

/** Already paid, cancelled, expired or moved on: the page you land on shows the real state. */
function ignoreWrongState(error: unknown) {
  const code = errorCode(error);
  if (code === 'INVALID_STATE' || code === 'EXPIRED') return;
  throw error;
}
