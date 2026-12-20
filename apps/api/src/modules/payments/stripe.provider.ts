import { Injectable, NotImplementedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CURRENCIES,
  MIN_CHARGE_MINOR,
  money,
  type Currency,
} from '@eco/shared';
import Stripe from 'stripe';

import type { Env } from '../../config/env.js';
import type { PaymentEvent, PaymentProvider } from './payment-provider.js';

/** Stripe implementation (UAE, AED; card + Apple Pay + Google Pay only — spec §7). */
@Injectable()
export class StripePaymentProvider implements PaymentProvider {
  private readonly stripe: Stripe | undefined;
  private readonly webhookSecret: string;

  constructor(config: ConfigService<Env, true>) {
    const key = config.get('STRIPE_SECRET_KEY', { infer: true });
    this.stripe = key ? new Stripe(key) : undefined;
    this.webhookSecret = config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
  }

  async createCheckout(
    input: Parameters<PaymentProvider['createCheckout']>[0],
  ) {
    if (input.amount.amountMinor < MIN_CHARGE_MINOR[input.amount.currency]) {
      throw new RangeError(`Below the minimum ${input.amount.currency} charge`);
    }
    const session = await this.client().checkout.sessions.create(
      {
        mode: 'payment',
        client_reference_id: input.orderId,
        customer_email: input.customerEmail,
        metadata: { orderId: input.orderId },
        payment_intent_data: { metadata: { orderId: input.orderId } },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: input.amount.currency.toLowerCase(),
              unit_amount: input.amount.amountMinor,
              product_data: { name: `ECO order ${input.orderNumber}` },
            },
          },
        ],
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
      },
      { idempotencyKey: input.idempotencyKey },
    );
    if (!session.url) throw new Error('Stripe returned no payment page');
    return { url: session.url };
  }

  parseWebhook(rawBody: Buffer, signature: string): PaymentEvent {
    if (!this.webhookSecret) {
      throw new NotImplementedException(
        'Stripe webhooks are not configured (STRIPE_WEBHOOK_SECRET)',
      );
    }
    const event = this.client().webhooks.constructEvent(
      rawBody,
      signature,
      this.webhookSecret,
    );
    if (
      event.type !== 'checkout.session.completed' &&
      event.type !== 'checkout.session.async_payment_succeeded'
    ) {
      return { type: 'ignored' };
    }
    const session = event.data.object;
    const orderId = session.metadata?.orderId;
    const intent =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id;
    const currency = session.currency?.toUpperCase() as Currency | undefined;
    if (
      session.payment_status !== 'paid' ||
      !orderId ||
      !intent ||
      session.amount_total == null ||
      !currency ||
      !CURRENCIES.includes(currency)
    ) {
      return { type: 'ignored' };
    }
    return {
      type: 'paid',
      orderId,
      providerPaymentId: intent,
      amount: money(session.amount_total, currency),
    };
  }

  async createPayment(input: Parameters<PaymentProvider['createPayment']>[0]) {
    if (input.amount.amountMinor < MIN_CHARGE_MINOR[input.amount.currency]) {
      throw new RangeError(`Below the minimum ${input.amount.currency} charge`);
    }
    const intent = await this.client().paymentIntents.create(
      {
        amount: input.amount.amountMinor,
        currency: input.amount.currency.toLowerCase(),
        metadata: { reference: input.reference },
        receipt_email: input.customerEmail,
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return {
      providerPaymentId: intent.id,
      clientSecret: intent.client_secret ?? '',
    };
  }

  async refund(input: Parameters<PaymentProvider['refund']>[0]) {
    const refund = await this.client().refunds.create(
      {
        payment_intent: input.providerPaymentId,
        amount: input.amount.amountMinor,
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return { providerRefundId: refund.id };
  }

  private client(): Stripe {
    if (!this.stripe)
      throw new NotImplementedException(
        'Stripe is not configured (STRIPE_SECRET_KEY)',
      );
    return this.stripe;
  }
}
