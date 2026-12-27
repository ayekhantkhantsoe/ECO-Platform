import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotImplementedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DISPUTE_HOLD_DAYS,
  isLocale,
  money,
  OPEN_RETURN_STATUSES,
  RETURN_WINDOW_DAYS,
  type PayoutsView,
} from '@eco/shared';

import type { Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { sellerMoney } from '../orders/orders.service.js';
import {
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from '../payments/payment-provider.js';

const DAY_MS = 86_400_000;
const BATCH = 50;

const MONEY_SELECT = {
  id: true,
  fulfillmentStatus: true,
  totalMinor: true,
  items: { select: { commissionMinor: true } },
  returnRequests: {
    where: { status: 'REFUNDED' as const },
    select: { refundMinor: true, commissionReversedMinor: true },
  },
};

/** Seller accounts (M1) and paying shops once the return window has passed (M5). */
@Injectable()
export class PayoutsService {
  private readonly log = new Logger(PayoutsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async overview(userId: string): Promise<PayoutsView> {
    const shop = await this.shopOf(userId);
    let { payoutsEnabled } = shop;
    // Ask the provider until it says yes, so this works even if a webhook was missed.
    if (shop.stripeAccountId && !payoutsEnabled) {
      try {
        ({ payoutsEnabled } = await this.provider.getSellerAccount(
          shop.stripeAccountId,
        ));
        if (payoutsEnabled) {
          await this.prisma.shop.update({
            where: { id: shop.id },
            data: { payoutsEnabled },
          });
        }
      } catch (error) {
        this.log.warn(`Could not check a seller account: ${message(error)}`);
      }
    }

    const [pending, paid, total] = await Promise.all([
      // Only card payments can be passed on; test payments never moved money.
      this.prisma.shopOrder.findMany({
        where: {
          shopId: shop.id,
          paidOutAt: null,
          fulfillmentStatus: { not: 'CANCELED' },
          order: {
            paymentStatus: 'SUCCEEDED',
            providerPaymentId: { not: null },
          },
        },
        select: MONEY_SELECT,
      }),
      this.prisma.shopOrder.findMany({
        where: { shopId: shop.id, paidOutAt: { not: null } },
        orderBy: { paidOutAt: 'desc' },
        take: BATCH,
        select: {
          id: true,
          payoutMinor: true,
          paidOutAt: true,
          order: { select: { number: true } },
        },
      }),
      this.prisma.shopOrder.aggregate({
        where: { shopId: shop.id, paidOutAt: { not: null } },
        _sum: { payoutMinor: true },
      }),
    ]);

    return {
      connected: shop.stripeAccountId !== null,
      payoutsEnabled,
      pendingMinor: pending.reduce(
        (sum, r) => sum + sellerMoney(r).earningsMinor,
        0,
      ),
      paidMinor: total._sum.payoutMinor ?? 0,
      payouts: paid.map((r) => ({
        shopOrderId: r.id,
        orderNumber: r.order.number,
        amountMinor: r.payoutMinor ?? 0,
        paidOutAt: r.paidOutAt!.toISOString(),
      })),
    };
  }

  /** Where the seller goes to give the provider their identity and bank details. */
  async startOnboarding(
    userId: string,
    email: string | undefined,
    locale: string,
  ): Promise<{ url: string }> {
    const shop = await this.shopOf(userId);
    if (shop.status !== 'ACTIVE') {
      throw new ConflictException({ code: 'SHOP_NOT_ACTIVE' });
    }
    const lang = isLocale(locale) ? locale : 'en';
    const origin = this.config
      .get('WEB_ORIGIN', { infer: true })
      .split(',')[0]!
      .trim();
    const page = `${origin}/${lang}/account/shop/payouts`;

    try {
      let accountId = shop.stripeAccountId;
      if (!accountId) {
        ({ accountId } = await this.provider.createSellerAccount({
          shopId: shop.id,
          shopName: shop.name,
          businessType: shop.businessType,
          email,
          idempotencyKey: `seller-account-${shop.id}`,
        }));
        await this.prisma.shop.updateMany({
          where: { id: shop.id, stripeAccountId: null },
          data: { stripeAccountId: accountId },
        });
      }
      return await this.provider.createSellerOnboardingLink({
        accountId,
        refreshUrl: page,
        returnUrl: page,
      });
    } catch (error) {
      if (error instanceof NotImplementedException) throw error;
      this.log.error(`Seller onboarding failed: ${message(error)}`);
      throw new BadGatewayException({ code: 'PAYOUT_SETUP_FAILED' });
    }
  }

  /**
   * Transfers each delivered order's share to its shop once nothing can change it: the return
   * window is over and no return is still open. Safe to run again, and on several instances,
   * because an order is claimed before money moves.
   */
  async payDue(now = new Date()): Promise<number> {
    const due = await this.prisma.shopOrder.findMany({
      where: {
        fulfillmentStatus: 'DELIVERED',
        deliveredAt: {
          lt: new Date(now.getTime() - RETURN_WINDOW_DAYS * DAY_MS),
        },
        paidOutAt: null,
        order: { paymentStatus: 'SUCCEEDED', providerPaymentId: { not: null } },
        shop: { payoutsEnabled: true, stripeAccountId: { not: null } },
        returnRequests: {
          none: {
            OR: [
              { status: { in: [...OPEN_RETURN_STATUSES] } },
              {
                status: 'REJECTED',
                updatedAt: {
                  gt: new Date(now.getTime() - DISPUTE_HOLD_DAYS * DAY_MS),
                },
              },
            ],
          },
        },
      },
      orderBy: { deliveredAt: 'asc' },
      take: BATCH,
      select: {
        ...MONEY_SELECT,
        shop: { select: { stripeAccountId: true } },
        order: { select: { currency: true, providerPaymentId: true } },
      },
    });

    let paid = 0;
    for (const row of due) {
      const amount = Math.max(sellerMoney(row).earningsMinor, 0);
      const { count } = await this.prisma.shopOrder.updateMany({
        where: { id: row.id, paidOutAt: null },
        data: { paidOutAt: now, payoutMinor: amount },
      });
      if (count === 0 || amount === 0) continue;
      try {
        const { providerTransferId } = await this.provider.transfer({
          accountId: row.shop.stripeAccountId!,
          amount: money(amount, row.order.currency),
          sourcePaymentId: row.order.providerPaymentId!,
          reference: row.id,
          idempotencyKey: `payout-${row.id}`,
        });
        await this.prisma.shopOrder.update({
          where: { id: row.id },
          data: { payoutTransferId: providerTransferId },
        });
        paid++;
      } catch (error) {
        // Release the claim; the next run repeats the call with the same key.
        this.log.error(`Payout for ${row.id} failed: ${message(error)}`);
        await this.prisma.shopOrder.update({
          where: { id: row.id },
          data: { paidOutAt: null, payoutMinor: null },
        });
      }
    }
    return paid;
  }

  private async shopOf(userId: string) {
    const shop = await this.prisma.shop.findUnique({
      where: { ownerId: userId },
      select: {
        id: true,
        name: true,
        status: true,
        businessType: true,
        stripeAccountId: true,
        payoutsEnabled: true,
      },
    });
    if (!shop) throw new ForbiddenException({ code: 'NO_SHOP' });
    return shop;
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
