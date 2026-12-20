import 'server-only';

import type {
  CheckoutSummary,
  OrderRow,
  OrderView,
  SellerOrderView,
} from '@eco/shared';

import { apiAsUser } from '@/lib/api-server';

/** What the signed-in customer would pay now (calculated by the API). */
export function getCheckoutSummary(): Promise<CheckoutSummary> {
  return apiAsUser<CheckoutSummary>('/checkout/summary');
}

export function getMyOrders(): Promise<OrderRow[]> {
  return apiAsUser<OrderRow[]>('/orders');
}

export function getOrder(id: string): Promise<OrderView> {
  return apiAsUser<OrderView>(`/orders/${id}`);
}

/** The signed-in seller's paid orders. */
export function getSellerOrders(): Promise<SellerOrderView[]> {
  return apiAsUser<SellerOrderView[]>('/seller/orders');
}

/** Which ways to pay the API has switched on. */
export function getPaymentOptions(): Promise<{
  card: boolean;
  testPayments: boolean;
}> {
  return apiAsUser('/payments/options');
}
