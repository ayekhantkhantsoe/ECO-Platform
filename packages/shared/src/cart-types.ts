/** Response shapes of the cart API (apps/api/src/modules/cart). */
import type { CartLineIssue } from './cart.js';
import type { Localized, ProductImage, ShopRef } from './catalog-types.js';
import type { Money } from './money.js';

export type CartLineView = {
  variantId: string;
  product: {
    slug: string;
    name: Localized;
    brand: string | null;
    shop: ShopRef;
    image: ProductImage | null;
  } | null;
  options: Record<string, string>;
  unitPrice: Money | null;
  quantity: number;
  /** unitPrice × the quantity that can actually be bought now. */
  lineTotal: Money | null;
  savedForLater: boolean;
  /** Most units this line can hold right now (stock and policy). */
  maxQuantity: number;
  /** Units left when it's 3 or fewer. */
  fewLeft: number | null;
  issue: CartLineIssue | null;
  /** Set when the price changed since the line was added. */
  previousPrice: Money | null;
};

/**
 * Active (not saved-for-later) lines of one shop, in bag order. A marketplace bag is shown
 * grouped by shop because each shop prepares its own part of the order (D01a). Delivery per
 * shop is not priced here yet: who delivers is open question 3 in the decision log.
 */
export type CartShopGroup = {
  /** null for lines whose product no longer exists. */
  shop: ShopRef | null;
  variantIds: string[];
  /** Units of this shop that count towards the subtotal. */
  itemCount: number;
  subtotal: Money;
};

export type CartView = {
  lines: CartLineView[];
  /** Active lines grouped by shop, in the order each shop first appears in the bag. */
  groups: CartShopGroup[];
  /** Units that count towards the subtotal (not saved for later, not unavailable). */
  itemCount: number;
  subtotal: Money;
  /** UAE VAT included in the subtotal (prices are VAT-inclusive, decision log). */
  vatIncluded: Money;
};

export type MergeOutcome = 'ADDED' | 'COMBINED' | 'LIMITED' | 'UNAVAILABLE';

/** What happened to each guest line on sign-in (A9 "We added 3 items from this device"). */
export type MergeReport = {
  lines: { variantId: string; outcome: MergeOutcome; quantity: number }[];
};
