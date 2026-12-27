/** A return the shop rejected holds the payout this long, so the customer can escalate it. */
export const DISPUTE_HOLD_DAYS = 7;

export type PayoutRow = {
  shopOrderId: string;
  orderNumber: string;
  amountMinor: number;
  paidOutAt: string;
};

export type PayoutsView = {
  /** The seller has started setting up the account. */
  connected: boolean;
  /** The account is verified and money can be sent to it. */
  payoutsEnabled: boolean;
  /** Earned from paid orders and not transferred yet. */
  pendingMinor: number;
  paidMinor: number;
  payouts: PayoutRow[];
};
