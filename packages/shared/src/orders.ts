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
