import { z } from 'zod';

import type { AddressLike } from './address.js';
import type { Localized, ShopRef } from './catalog-types.js';
import type { Currency } from './money.js';
import type { FulfillmentStatus, PaymentStatus } from './status.js';

/**
 * Flat delivery fee per shop, VAT included (decision M3). One platform-wide amount for now:
 * a per-shop fee and free-delivery threshold arrive with shop settings.
 */
export const DELIVERY_FEE_MINOR = 1500;

/**
 * An order nobody pays within this time is cancelled and its stock goes back on sale.
 * Customers see the deadline as `OrderView.expiresAt`.
 */
export const UNPAID_ORDER_TTL_MINUTES = 30;

/** When an unpaid order placed at `createdAt` stops holding its stock. */
export function unpaidOrderExpiry(createdAt: Date): Date {
  return new Date(createdAt.getTime() + UNPAID_ORDER_TTL_MINUTES * 60_000);
}

export const checkoutInputSchema = z.object({
  addressId: z.uuid(),
  /** A new random value per "Place order" attempt; repeating it never creates a second order. */
  idempotencyKey: z.string().min(8).max(100),
  /** The total the customer saw. If the server's total differs, nothing is placed. */
  expectedTotalMinor: z.number().int().positive(),
});
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;

export type CheckoutIssueCode =
  'UNAVAILABLE' | 'NOT_ENOUGH_STOCK' | 'OWN_PRODUCT';

export type CheckoutLine = {
  variantId: string;
  productSlug: string;
  name: Localized;
  options: Record<string, string>;
  imageUrl: string | null;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
  issue: CheckoutIssueCode | null;
};

export type CheckoutGroup = {
  shop: ShopRef;
  lines: CheckoutLine[];
  subtotalMinor: number;
  deliveryMinor: number;
  totalMinor: number;
};

/** What the customer is about to pay, calculated by the server (spec S5 review panel). */
export type CheckoutSummary = {
  currency: Currency;
  groups: CheckoutGroup[];
  subtotalMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  /** UAE VAT already inside the total */
  vatMinor: number;
  /** False while any line has an issue or the bag is empty. */
  canPlace: boolean;
};

export type OrderItemView = {
  id: string;
  productSlug: string;
  name: Localized;
  options: Record<string, string>;
  imageUrl: string | null;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
};

export type ShopOrderView = {
  id: string;
  shop: ShopRef;
  fulfillmentStatus: FulfillmentStatus;
  subtotalMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  items: OrderItemView[];
};

/** Payment and fulfilment are separate tracks and never share one badge (spec S5). */
export type OrderView = {
  id: string;
  number: string;
  currency: Currency;
  paymentStatus: PaymentStatus;
  paidAt: string | null;
  subtotalMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  vatMinor: number;
  address: AddressLike;
  shopOrders: ShopOrderView[];
  createdAt: string;
  /** While waiting for payment: when the order is cancelled and its stock released. */
  expiresAt: string | null;
};

export type OrderRow = {
  id: string;
  number: string;
  currency: Currency;
  paymentStatus: PaymentStatus;
  totalMinor: number;
  itemCount: number;
  fulfillment: FulfillmentStatus[];
  createdAt: string;
};

/** A paid order's part for the signed-in seller's shop. */
export type SellerOrderView = {
  id: string;
  orderNumber: string;
  createdAt: string;
  fulfillmentStatus: FulfillmentStatus;
  subtotalMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  currency: Currency;
  address: AddressLike;
  items: OrderItemView[];
};

/** Forward steps a seller can take (cancel and refund come with returns, M8). */
export const NEXT_FULFILLMENT: Partial<
  Record<FulfillmentStatus, FulfillmentStatus>
> = {
  UNFULFILLED: 'PACKING',
  PACKING: 'SHIPPED',
  SHIPPED: 'DELIVERED',
};

// ── Staff (admin) view of orders ────────────────────────────────────────

export const ADMIN_ORDERS_PAGE_SIZE = 25;

export type AdminOrderRow = {
  id: string;
  number: string;
  createdAt: string;
  currency: Currency;
  paymentStatus: PaymentStatus;
  totalMinor: number;
  customer: { email: string | null; fullName: string | null };
  shopCount: number;
  fulfillment: FulfillmentStatus[];
};

export type AdminOrderList = {
  items: AdminOrderRow[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

/** Staff read the same receipt the customer sees, plus who bought. */
export type AdminOrderView = OrderView & {
  customer: {
    id: string;
    email: string | null;
    fullName: string | null;
    phone: string | null;
  };
};
