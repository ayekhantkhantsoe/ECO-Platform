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
  private readonly connectWebhookSecret: string;
  private readonly accountType: 'express' | 'custom';

  constructor(config: ConfigService<Env, true>) {
    const key = config.get('STRIPE_SECRET_KEY', { infer: true });
    this.stripe = key ? new Stripe(key) : undefined;
    this.webhookSecret = config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
    this.connectWebhookSecret = config.get('STRIPE_CONNECT_WEBHOOK_SECRET', {
      infer: true,
    });
    this.accountType =
      config.get('STRIPE_CONNECT_ACCOUNT_TYPE', { infer: true }) || 'express';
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
        line_items: checkoutLines(input),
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
    const event = this.verify(rawBody, signature);
    if (event.type === 'account.updated') {
      const account = event.data.object;
      return {
        type: 'account',
        accountId: account.id,
        payoutsEnabled: canBePaid(account),
      };
    }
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

  async createSellerAccount(
    input: Parameters<PaymentProvider['createSellerAccount']>[0],
  ) {
    const account = await this.client().accounts.create(
      {
        type: this.accountType,
        country: 'AE',
        email: input.email,
        business_type:
          input.businessType === 'COMPANY' ? 'company' : 'individual',
        capabilities: { transfers: { requested: true } },
        business_profile: { name: input.shopName },
        metadata: { shopId: input.shopId },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return { accountId: account.id };
  }

  async createSellerOnboardingLink(
    input: Parameters<PaymentProvider['createSellerOnboardingLink']>[0],
  ) {
    const link = await this.client().accountLinks.create({
      account: input.accountId,
      refresh_url: input.refreshUrl,
      return_url: input.returnUrl,
      type: 'account_onboarding',
    });
    return { url: link.url };
  }

  async getSellerAccount(accountId: string) {
    const account = await this.client().accounts.retrieve(accountId);
    return { payoutsEnabled: canBePaid(account) };
  }

  async transfer(input: Parameters<PaymentProvider['transfer']>[0]) {
    const intent = await this.client().paymentIntents.retrieve(
      input.sourcePaymentId,
    );
    const charge =
      typeof intent.latest_charge === 'string'
        ? intent.latest_charge
        : intent.latest_charge?.id;
    if (!charge) throw new Error('The payment has no charge to transfer from');
    const transfer = await this.client().transfers.create(
      {
        amount: input.amount.amountMinor,
        currency: input.amount.currency.toLowerCase(),
        destination: input.accountId,
        // Ties the transfer to this charge, so it cannot fail for lack of balance.
        source_transaction: charge,
        metadata: { reference: input.reference },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return { providerTransferId: transfer.id };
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

  /** Events of the platform and of connected accounts may be signed with different secrets. */
  private verify(rawBody: Buffer, signature: string) {
    try {
      return this.client().webhooks.constructEvent(
        rawBody,
        signature,
        this.webhookSecret,
      );
    } catch (error) {
      if (!this.connectWebhookSecret) throw error;
      return this.client().webhooks.constructEvent(
        rawBody,
        signature,
        this.connectWebhookSecret,
      );
    }
  }

  private client(): Stripe {
    if (!this.stripe)
      throw new NotImplementedException(
        'Stripe is not configured (STRIPE_SECRET_KEY)',
      );
    return this.stripe;
  }
}

function canBePaid(account: {
  payouts_enabled?: boolean;
  capabilities?: { transfers?: string };
}): boolean {
  return (
    account.payouts_enabled === true &&
    account.capabilities?.transfers === 'active'
  );
}

/**
 * One row per item on Stripe's page. The charge must equal the order total, so if the rows
 * don't add up (or there are too many for one page) the order is shown as a single row.
 */
export function checkoutLines(
  input: Parameters<PaymentProvider['createCheckout']>[0],
) {
  const currency = input.amount.currency.toLowerCase();
  const row = (name: string, unitAmount: number, quantity: number) => ({
    quantity,
    price_data: {
      currency,
      unit_amount: unitAmount,
      product_data: { name },
    },
  });
  const lines = input.lines ?? [];
  const sum = lines.reduce((n, l) => n + l.unitAmountMinor * l.quantity, 0);
  if (
    lines.length === 0 ||
    lines.length > 100 ||
    sum !== input.amount.amountMinor
  ) {
    return [row(`ECO order ${input.orderNumber}`, input.amount.amountMinor, 1)];
  }
  return lines.map((l) => row(l.name, l.unitAmountMinor, l.quantity));
}
