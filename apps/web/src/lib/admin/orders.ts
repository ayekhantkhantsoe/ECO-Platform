import 'server-only';

import type { AdminOrderList, AdminOrderView } from '@eco/shared';

import { apiAsUser } from '@/lib/api-server';

/** Staff: every order, newest first, with search and a payment filter. */
export function getAdminOrders(filter: {
  q?: string;
  payment?: string;
  page: number;
}): Promise<AdminOrderList> {
  const params = new URLSearchParams();
  if (filter.q) params.set('q', filter.q);
  if (filter.payment) params.set('payment', filter.payment);
  if (filter.page > 1) params.set('page', String(filter.page));
  const query = params.size ? `?${params}` : '';
  return apiAsUser<AdminOrderList>(`/admin/orders${query}`);
}

export function getAdminOrder(id: string): Promise<AdminOrderView> {
  return apiAsUser<AdminOrderView>(`/admin/orders/${id}`);
}
