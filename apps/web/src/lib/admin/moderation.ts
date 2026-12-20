import 'server-only';

import type { AdminProductRow, AdminShopRow } from '@eco/shared';

import { apiAsUser } from '@/lib/api-server';

/** Staff: products of every shop, newest first. */
export function getAdminProducts(filter: {
  q?: string;
  hidden?: boolean;
}): Promise<AdminProductRow[]> {
  const params = new URLSearchParams();
  if (filter.q) params.set('q', filter.q);
  if (filter.hidden) params.set('hidden', '1');
  const query = params.size ? `?${params}` : '';
  return apiAsUser<AdminProductRow[]>(`/admin/products${query}`);
}

/** Staff: every shop, newest first. */
export function getAdminShops(): Promise<AdminShopRow[]> {
  return apiAsUser<AdminShopRow[]>('/admin/shops');
}
