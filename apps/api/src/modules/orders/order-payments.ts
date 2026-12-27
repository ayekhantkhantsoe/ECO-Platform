import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { money } from '@eco/shared';

import type { Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  PAYMENT_PROVIDER,
  type PaymentEvent,
  type PaymentProvider,
} from '../payments/payment-provider.js';
import { OrderEmails } from './order-emails.js';
import { OrdersService, unpaidCutoff } from './orders.service.js';

const LOCALES = ['en', 'ar'];

/**
 * Card payment for an order through the provider's hosted page. Only a verified webhook can
 * mark an order paid; the customer coming back to the site proves nothing.
 */
@Injectable()
export class OrderPayments {
  private readonly log = new Logger(OrderPayments.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly orders: OrdersService,
    private readonly emails: OrderEmails,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  /** What the pay page may offer. */
  options() {
    const testPayments =
      (this.config.get('ALLOW_TEST_PAYMENTS', { infer: true }) ??
        (this.config.get('NODE_ENV', { infer: true }) !== 'production'
          ? 'true'
          : 'false')) === 'true';
    return {
      card: Boolean(
        this.config.get('STRIPE_SECRET_KEY', { infer: true }) &&
        this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true }),
      ),
      testPayments,
    };
  }

  /** Returns the address of the hosted payment page for the caller's unpaid order. */
  async startCheckout(
    userId: string,
    id: string,
    locale: string,
  ): Promise<{ url: string }> {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      select: {
        id: true,
        number: true,
        totalMinor: true,
        currency: true,
        paymentStatus: true,
        createdAt: true,
        deliveryMinor: true,
        user: { select: { email: true } },
        shopOrders: {
          select: {
            items: {
              select: { name: true, unitPriceMinor: true, quantity: true },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException();
    if (order.paymentStatus !== 'REQUIRES_PAYMENT') {
      throw new ConflictException({
        code: 'INVALID_STATE',
        paymentStatus: order.paymentStatus,
      });
    }
    if (order.createdAt < unpaidCutoff(new Date())) {
      await this.orders.expireUnpaid();
      throw new ConflictException({ code: 'EXPIRED' });
    }

    const lang = LOCALES.includes(locale) ? locale : 'en';
    const origin = this.config
      .get('WEB_ORIGIN', { infer: true })
      .split(',')[0]!
      .trim();
    return this.provider.createCheckout({
      orderId: order.id,
      orderNumber: order.number,
      amount: money(order.totalMinor, order.currency),
      customerEmail: order.user.email ?? undefined,
      lines: paymentLines(order, lang),
      successUrl: `${origin}/${lang}/account/orders/${order.id}?paid=1`,
      cancelUrl: `${origin}/${lang}/checkout/pay/${order.id}`,
      // The page is the same for the same order and language, so repeats reuse it.
      idempotencyKey: `checkout-v2-${order.id}-${lang}`,
    });
  }

  /** Checks the signature and reads the event; throws when it is not genuine. */
  parse(rawBody: Buffer, signature: string): PaymentEvent {
    return this.provider.parseWebhook(rawBody, signature);
  }

  /** Applies a verified webhook. Safe to receive the same event many times. */
  async handle(event: PaymentEvent): Promise<void> {
    if (event.type === 'account') {
      await this.prisma.shop.updateMany({
        where: { stripeAccountId: event.accountId },
        data: { payoutsEnabled: event.payoutsEnabled },
      });
      return;
    }
    if (event.type !== 'paid') return;

    const order = await this.prisma.order.findUnique({
      where: { id: event.orderId },
      select: { totalMinor: true, currency: true, paymentStatus: true },
    });
    if (!order) {
      this.log.error(`Payment for an unknown order ${event.orderId}`);
      return;
    }
    if (
      order.totalMinor !== event.amount.amountMinor ||
      order.currency !== event.amount.currency
    ) {
      // Never mark an order paid for a different amount; a person has to look at this.
      this.log.error(
        `Payment for order ${event.orderId} does not match its total; left unpaid`,
      );
      return;
    }

    const { count } = await this.prisma.order.updateMany({
      where: { id: event.orderId, paymentStatus: 'REQUIRES_PAYMENT' },
      data: {
        paymentStatus: 'SUCCEEDED',
        paidAt: new Date(),
        providerPaymentId: event.providerPaymentId,
      },
    });
    if (count === 1) {
      void this.emails.orderPaid(event.orderId);
      return;
    }

    if (order.paymentStatus === 'CANCELED') {
      // Paid after the order was cancelled (expired): its stock is back on sale, so give the
      // money back instead of shipping something we may no longer have.
      this.log.warn(
        `Order ${event.orderId} was paid after it was cancelled; refunding`,
      );
      await this.provider.refund({
        providerPaymentId: event.providerPaymentId,
        amount: event.amount,
        idempotencyKey: `late-${event.orderId}`,
      });
    }
    // Already paid: the same event arrived twice. Nothing to do.
  }
}

/** The rows Stripe lists: each item, then delivery. */
function paymentLines(
  order: {
    deliveryMinor: number;
    shopOrders?: {
      items: { name: unknown; unitPriceMinor: number; quantity: number }[];
    }[];
  },
  lang: string,
) {
  const lines = (order.shopOrders ?? []).flatMap((s) =>
    s.items.map((i) => {
      const name = i.name as Record<string, string | undefined>;
      return {
        name: name[lang] ?? name.en ?? 'Item',
        unitAmountMinor: i.unitPriceMinor,
        quantity: i.quantity,
      };
    }),
  );
  if (order.deliveryMinor > 0) {
    lines.push({
      name: lang === 'ar' ? 'التوصيل' : 'Delivery',
      unitAmountMinor: order.deliveryMinor,
      quantity: 1,
    });
  }
  return lines;
}
