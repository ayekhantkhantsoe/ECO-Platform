import type { Money } from '@eco/shared';

/**
 * Provider-agnostic payment port (decision log: keep Payments behind an adapter).
 * Feature modules depend on this interface, never on the Stripe SDK directly.
 */
export interface PaymentProvider {
  /** Create (or return the existing, for the same idempotency key) payment intent. */
  createPayment(input: {
    amount: Money;
    idempotencyKey: string;
    /** Our reference, e.g. checkout attempt / quote / campaign participation id */
    reference: string;
    customerEmail?: string;
  }): Promise<{ providerPaymentId: string; clientSecret: string }>;

  /** A hosted payment page for one order. The customer pays there; a webhook confirms it. */
  createCheckout(input: {
    orderId: string;
    orderNumber: string;
    amount: Money;
    customerEmail?: string;
    /** What the page lists. Used only when it adds up to `amount`. */
    lines?: { name: string; unitAmountMinor: number; quantity: number }[];
    successUrl: string;
    cancelUrl: string;
    idempotencyKey: string;
  }): Promise<{ url: string }>;

  /** Creates the seller's account that payouts go to. */
  createSellerAccount(input: {
    shopId: string;
    shopName: string;
    businessType: 'INDIVIDUAL' | 'COMPANY';
    email?: string;
    idempotencyKey: string;
  }): Promise<{ accountId: string }>;

  /** A one-time link to the provider's own pages where the seller gives their details. */
  createSellerOnboardingLink(input: {
    accountId: string;
    refreshUrl: string;
    returnUrl: string;
  }): Promise<{ url: string }>;

  getSellerAccount(accountId: string): Promise<{ payoutsEnabled: boolean }>;

  /** Moves a shop's share of one customer payment to the shop's account. */
  transfer(input: {
    accountId: string;
    amount: Money;
    /** The customer payment the money comes from */
    sourcePaymentId: string;
    reference: string;
    idempotencyKey: string;
  }): Promise<{ providerTransferId: string }>;

  /** Verifies the webhook signature and says what happened. Throws when it is not genuine. */
  parseWebhook(rawBody: Buffer, signature: string): PaymentEvent;

  refund(input: {
    providerPaymentId: string;
    amount: Money;
    idempotencyKey: string;
  }): Promise<{ providerRefundId: string }>;
}

/** What a provider's webhook told us, reduced to what ECO cares about. */
export type PaymentEvent =
  | {
      type: 'paid';
      orderId: string;
      providerPaymentId: string;
      amount: Money;
    }
  | { type: 'account'; accountId: string; payoutsEnabled: boolean }
  | { type: 'ignored' };

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
