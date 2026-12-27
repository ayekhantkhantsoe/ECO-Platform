import 'server-only';

import type { AdminCustomerRow, AdminRefundRow, AuditEntry } from '@eco/shared';

import { apiAsUser } from '@/lib/api-server';

export function getAuditLog(): Promise<AuditEntry[]> {
  return apiAsUser<AuditEntry[]>('/admin/audit');
}

export function getAdminRefunds(): Promise<AdminRefundRow[]> {
  return apiAsUser<AdminRefundRow[]>('/admin/refunds');
}

export function getAdminCustomers(q?: string): Promise<AdminCustomerRow[]> {
  const query = q ? `?q=${encodeURIComponent(q)}` : '';
  return apiAsUser<AdminCustomerRow[]>(`/admin/customers${query}`);
}
