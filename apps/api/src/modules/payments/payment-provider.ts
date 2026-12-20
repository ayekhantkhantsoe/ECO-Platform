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
    successUrl: string;
    cancelUrl: string;
    idempotencyKey: string;
  }): Promise<{ url: string }>;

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
  | { type: 'ignored' };

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
