import { z } from 'zod';

/**
 * Cart rules shared by the API and the web app (decision D04: guests keep a bag on their
 * device; it merges into the account bag on sign-in).
 */

/** Most units of one variant per line (spec §6 QuantityStepper: policy max, not "99"). */
export const MAX_LINE_QUANTITY = 10;
/** Most distinct lines in a bag, guest or account. */
export const MAX_CART_LINES = 50;

export const cartLineInputSchema = z.object({
  variantId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  savedForLater: z.boolean().optional().default(false),
  /** Unit price (minor units) when the guest added it; lets the bag say "Price dropped from …". */
  addedPriceMinor: z.number().int().min(0).optional(),
});

/** What a guest bag stores on the device and sends to POST /cart/quote and /cart/merge. */
export const guestCartSchema = z.object({
  items: z.array(cartLineInputSchema).max(MAX_CART_LINES),
});

export type CartLineInput = z.input<typeof cartLineInputSchema>;
export type GuestCart = z.input<typeof guestCartSchema>;

/** Why a line can't be bought as it is. */
export const CART_LINE_ISSUES = [
  'UNAVAILABLE',
  'OUT_OF_STOCK',
  'QUANTITY_REDUCED',
] as const;
export type CartLineIssue = (typeof CART_LINE_ISSUES)[number];
