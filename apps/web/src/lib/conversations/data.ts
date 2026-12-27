import type { RequestDraft, RequestRow, RequestView } from '@eco/shared';

import { apiAsUser } from '@/lib/api-server';

export type Side = 'customer' | 'shop' | 'admin';

const BASE: Record<Side, string> = {
  customer: '/conversations',
  shop: '/seller/conversations',
  admin: '/admin/conversations',
};

export function getRequests(side: Side): Promise<RequestRow[]> {
  return apiAsUser<RequestRow[]>(BASE[side]);
}

export function getRequest(side: Side, id: string): Promise<RequestView> {
  return apiAsUser<RequestView>(`${BASE[side]}/${encodeURIComponent(id)}`);
}

export function getRequestDraft(query: string): Promise<RequestDraft> {
  return apiAsUser<RequestDraft>(`/conversations/draft?${query}`);
}
