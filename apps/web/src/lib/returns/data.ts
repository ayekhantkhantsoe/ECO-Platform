import 'server-only';

import type { ReturnOptions, ReturnView } from '@eco/shared';

import { apiAsUser } from '@/lib/api-server';

export function getMyReturns(): Promise<ReturnView[]> {
  return apiAsUser<ReturnView[]>('/returns');
}

export function getMyReturn(id: string): Promise<ReturnView> {
  return apiAsUser<ReturnView>(`/returns/${id}`);
}

/** What can still be returned from one shop's part of an order. */
export function getReturnOptions(shopOrderId: string): Promise<ReturnOptions> {
  return apiAsUser<ReturnOptions>(`/returns/options/${shopOrderId}`);
}

export function getShopReturns(): Promise<ReturnView[]> {
  return apiAsUser<ReturnView[]>('/seller/returns');
}

export function getShopReturn(id: string): Promise<ReturnView> {
  return apiAsUser<ReturnView>(`/seller/returns/${id}`);
}

export function getAdminReturns(status?: string): Promise<ReturnView[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiAsUser<ReturnView[]>(`/admin/returns${query}`);
}

export function getAdminReturn(id: string): Promise<ReturnView> {
  return apiAsUser<ReturnView>(`/admin/returns/${id}`);
}
