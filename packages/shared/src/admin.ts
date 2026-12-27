import type { Currency } from './money.js';

export type AuditEntry = {
  id: string;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string;
  detail: string | null;
  createdAt: string;
};

/** Money sent back to a customer: a finished return, or a shop cancelling before shipping. */
export type AdminRefundRow = {
  kind: 'RETURN' | 'SHOP_CANCEL';
  reference: string;
  orderId: string;
  orderNumber: string;
  shopName: string;
  amountMinor: number;
  currency: Currency;
  /** False for test payments: nothing was charged. */
  toCard: boolean;
  at: string;
};

export type AdminCustomerRow = {
  id: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  role: 'CUSTOMER' | 'SELLER' | 'STAFF' | 'ADMIN';
  paidOrders: number;
  paidTotalMinor: number;
  joinedAt: string;
};
