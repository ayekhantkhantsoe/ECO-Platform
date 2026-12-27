import { z } from 'zod';

import type { Localized, ShopRef } from './catalog-types.js';
import type { Currency } from './money.js';

/** How long after delivery a customer may ask to return something (decision M8, Wyne 2026-12-20). */
export const RETURN_WINDOW_DAYS = 7;

/** The last moment a return can be requested for a part of an order delivered at `deliveredAt`. */
export function returnDeadline(deliveredAt: Date): Date {
  return new Date(deliveredAt.getTime() + RETURN_WINDOW_DAYS * 86_400_000);
}

/** Why the customer sends it back. The reason decides who pays for return shipping (M8). */
export const RETURN_REASONS = [
  'FAULTY',
  'WRONG_ITEM',
  'NOT_AS_DESCRIBED',
  'CHANGED_MIND',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

/** requested → approved → refunded; or rejected → (customer disputes) → staff decide. Keep in sync with the Prisma enum. */
export const RETURN_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'DISPUTED',
  'REFUNDED',
  'CLOSED',
  'CANCELED',
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

/** Still being handled by someone. */
export const OPEN_RETURN_STATUSES: readonly ReturnStatus[] = [
  'REQUESTED',
  'APPROVED',
  'DISPUTED',
];

/** Statuses whose items can no longer be returned again (their quantity is used up). */
export const USED_RETURN_STATUSES: readonly ReturnStatus[] = [
  ...OPEN_RETURN_STATUSES,
  'REFUNDED',
];

/** The seller is at fault: the seller pays return shipping and a full return refunds delivery too. */
export const SELLER_FAULT_REASONS: readonly ReturnReason[] = [
  'FAULTY',
  'WRONG_ITEM',
  'NOT_AS_DESCRIBED',
];

export type ReturnShippingPayer = 'SELLER' | 'CUSTOMER';

export function returnShippingPayer(reason: ReturnReason): ReturnShippingPayer {
  return SELLER_FAULT_REASONS.includes(reason) ? 'SELLER' : 'CUSTOMER';
}

/**
 * What the customer gets back: the price of the returned items, plus the delivery fee when
 * the seller is at fault and the whole shop order is going back.
 */
export function returnRefundMinor(input: {
  lines: { unitPriceMinor: number; quantity: number }[];
  deliveryMinor: number;
  reason: ReturnReason;
  returnsEverything: boolean;
}): number {
  const items = input.lines.reduce(
    (sum, l) => sum + l.unitPriceMinor * l.quantity,
    0,
  );
  const delivery =
    input.returnsEverything && SELLER_FAULT_REASONS.includes(input.reason)
      ? input.deliveryMinor
      : 0;
  return items + delivery;
}

const note = z.string().trim().min(1).max(1000);

export const createReturnSchema = z.object({
  shopOrderId: z.uuid(),
  reason: z.enum(RETURN_REASONS),
  note,
  items: z
    .array(
      z.object({
        orderItemId: z.uuid(),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1)
    .max(50),
});
export type CreateReturnInput = z.infer<typeof createReturnSchema>;

/** Approving may carry a note ("send it to this address"); rejecting needs a reason. */
/** Confirming the items came back; optionally put them back on sale. */
export const receiveReturnSchema = z.object({
  restock: z.boolean().default(false),
});
export const approveReturnSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});
export const noteRequiredSchema = z.object({ note });
export const resolveReturnSchema = z.object({
  decision: z.enum(['REFUND', 'UPHOLD']),
  note,
});

export const RETURNS_PAGE_LIMIT = 100;

export type ReturnItemView = {
  orderItemId: string;
  name: Localized;
  options: Record<string, string>;
  imageUrl: string | null;
  unitPriceMinor: number;
  quantity: number;
};

export type ReturnView = {
  id: string;
  number: string;
  status: ReturnStatus;
  reason: ReturnReason;
  returnShippingBy: ReturnShippingPayer;
  note: string;
  sellerNote: string | null;
  disputeNote: string | null;
  staffNote: string | null;
  currency: Currency;
  refundMinor: number;
  refundedAt: string | null;
  /** False when the order was paid with the test payment: nothing was charged, so nothing went back. */
  refundedToCard: boolean;
  restocked: boolean;
  order: { id: string; number: string };
  shopOrderId: string;
  shop: ShopRef;
  customer: { fullName: string | null; email: string | null };
  items: ReturnItemView[];
  createdAt: string;
  updatedAt: string;
};

/** What a customer may return from one shop's part of an order. */
export type ReturnOptions = {
  shopOrderId: string;
  order: { id: string; number: string };
  shop: ShopRef;
  currency: Currency;
  deadline: string;
  deliveryMinor: number;
  items: {
    orderItemId: string;
    name: Localized;
    options: Record<string, string>;
    imageUrl: string | null;
    unitPriceMinor: number;
    ordered: number;
    /** Not yet used by another return request. */
    available: number;
  }[];
};
