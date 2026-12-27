import { money } from '@eco/shared';
import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service.js';
import {
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from '../payments/payment-provider.js';
import { OrderEmails } from './order-emails.js';

/**
 * A shop cancels a paid order it has not shipped: the customer gets the shop's whole part
 * back (items and delivery) and the items go back on sale.
 */
@Injectable()
export class SellerCancelService {
  private readonly log = new Logger(SellerCancelService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: OrderEmails,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async cancel(
    userId: string,
    shopOrderId: string,
    reason: string,
  ): Promise<void> {
    const shop = await this.prisma.shop.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    });
    if (!shop) throw new ForbiddenException({ code: 'NO_SHOP' });

    const current = await this.prisma.shopOrder.findFirst({
      where: {
        id: shopOrderId,
        shopId: shop.id,
        order: { paymentStatus: 'SUCCEEDED' },
      },
      select: {
        fulfillmentStatus: true,
        totalMinor: true,
        order: { select: { currency: true, providerPaymentId: true } },
        items: { select: { variantId: true, quantity: true } },
      },
    });
    if (!current) throw new NotFoundException();
    const before = current.fulfillmentStatus;
    if (before !== 'UNFULFILLED' && before !== 'PACKING') {
      throw new ConflictException({ code: 'INVALID_STATE' });
    }

    // Claim it before paying out, so it cannot be shipped while the refund is in flight.
    const { count } = await this.prisma.shopOrder.updateMany({
      where: { id: shopOrderId, fulfillmentStatus: before },
      data: {
        fulfillmentStatus: 'CANCELED',
        cancelledAt: new Date(),
        cancelReason: reason,
      },
    });
    if (count === 0) throw new ConflictException({ code: 'INVALID_STATE' });

    let cancelRefundId: string | null = null;
    const { providerPaymentId, currency } = current.order;
    if (providerPaymentId) {
      try {
        const refund = await this.provider.refund({
          providerPaymentId,
          amount: money(current.totalMinor, currency),
          idempotencyKey: `cancel-${shopOrderId}`,
        });
        cancelRefundId = refund.providerRefundId;
      } catch (error) {
        // Put it back so the shop can try again; the same key can never refund twice.
        await this.prisma.shopOrder.updateMany({
          where: { id: shopOrderId, fulfillmentStatus: 'CANCELED' },
          data: {
            fulfillmentStatus: before,
            cancelledAt: null,
            cancelReason: null,
          },
        });
        this.log.error(
          `Refund for cancelled shop order ${shopOrderId} failed`,
          error instanceof Error ? error.message : 'unknown error',
        );
        throw new BadGatewayException({ code: 'REFUND_FAILED' });
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.shopOrder.update({
        where: { id: shopOrderId },
        data: { cancelRefundId },
      });
      for (const item of current.items) {
        if (!item.variantId) continue;
        await tx.productVariant.updateMany({
          where: { id: item.variantId },
          data: { stock: { increment: item.quantity } },
        });
      }
    });
    void this.emails.shopOrderCancelled(shopOrderId);
  }
}
