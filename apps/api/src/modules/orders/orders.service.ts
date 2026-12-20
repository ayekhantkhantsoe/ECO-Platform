import {
  NEXT_FULFILLMENT,
  type AddressLike,
  type FulfillmentStatus,
  type OrderItemView,
  type OrderRow,
  type OrderView,
  type SellerOrderView,
} from '@eco/shared';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { asLocalized, asOptions } from '../catalog/catalog.service.js';

const ITEM_SELECT = {
  id: true,
  productSlug: true,
  name: true,
  options: true,
  imageUrl: true,
  unitPriceMinor: true,
  quantity: true,
  lineTotalMinor: true,
} as const;

type ItemRow = Prisma.OrderItemGetPayload<{ select: typeof ITEM_SELECT }>;

/** Customer orders (spec S5 confirmation, U-area order list) and the seller's side of them (M3). */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async list(userId: string): Promise<OrderRow[]> {
    const orders = await this.prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        shopOrders: {
          select: {
            fulfillmentStatus: true,
            items: { select: { quantity: true } },
          },
        },
      },
    });
    return orders.map((o) => ({
      id: o.id,
      number: o.number,
      currency: o.currency,
      paymentStatus: o.paymentStatus,
      totalMinor: o.totalMinor,
      itemCount: o.shopOrders.reduce(
        (sum, s) => sum + s.items.reduce((n, i) => n + i.quantity, 0),
        0,
      ),
      fulfillment: o.shopOrders.map((s) => s.fulfillmentStatus),
      createdAt: o.createdAt.toISOString(),
    }));
  }

  async get(userId: string, id: string): Promise<OrderView> {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      include: {
        shopOrders: {
          orderBy: { createdAt: 'asc' },
          include: {
            shop: { select: { id: true, slug: true, name: true } },
            items: { select: ITEM_SELECT },
          },
        },
      },
    });
    if (!order) throw new NotFoundException();
    return {
      id: order.id,
      number: order.number,
      currency: order.currency,
      paymentStatus: order.paymentStatus,
      paidAt: order.paidAt?.toISOString() ?? null,
      subtotalMinor: order.subtotalMinor,
      deliveryMinor: order.deliveryMinor,
      totalMinor: order.totalMinor,
      vatMinor: order.vatMinor,
      address: order.address as AddressLike,
      createdAt: order.createdAt.toISOString(),
      shopOrders: order.shopOrders.map((s) => ({
        id: s.id,
        shop: s.shop,
        fulfillmentStatus: s.fulfillmentStatus,
        subtotalMinor: s.subtotalMinor,
        deliveryMinor: s.deliveryMinor,
        totalMinor: s.totalMinor,
        items: s.items.map(itemView),
      })),
    };
  }

  /**
   * Development stand-in for the card step: marks the order paid. Switched off in production
   * (ALLOW_TEST_PAYMENTS) and replaced by Stripe, where only a verified webhook may do this.
   */
  async testPay(userId: string, id: string): Promise<void> {
    const enabled =
      this.config.get('ALLOW_TEST_PAYMENTS', { infer: true }) ??
      (this.config.get('NODE_ENV', { infer: true }) !== 'production'
        ? 'true'
        : 'false');
    if (enabled !== 'true') throw new ForbiddenException({ code: 'DISABLED' });

    const { count } = await this.prisma.order.updateMany({
      where: { id, userId, paymentStatus: 'REQUIRES_PAYMENT' },
      data: { paymentStatus: 'SUCCEEDED', paidAt: new Date() },
    });
    if (count === 0) await this.explain(userId, id);
  }

  /** Cancels an order that has not been paid and gives its stock back. */
  async cancelUnpaid(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, userId, paymentStatus: 'REQUIRES_PAYMENT' },
        data: { paymentStatus: 'CANCELED' },
      });
      if (count === 0) return this.explain(userId, id, tx);

      const items = await tx.orderItem.findMany({
        where: { shopOrder: { orderId: id }, variantId: { not: null } },
        select: { variantId: true, quantity: true },
      });
      for (const item of items) {
        // A variant the seller deleted meanwhile simply has nothing to restock.
        await tx.productVariant.updateMany({
          where: { id: item.variantId! },
          data: { stock: { increment: item.quantity } },
        });
      }
      await tx.shopOrder.updateMany({
        where: { orderId: id },
        data: { fulfillmentStatus: 'CANCELED' },
      });
    });
  }

  // ── Seller side ───────────────────────────────────────────────────

  /** Paid orders for the caller's shop, newest first. Unpaid orders are not shown to sellers. */
  async sellerList(userId: string): Promise<SellerOrderView[]> {
    const shop = await this.shopOf(userId);
    const rows = await this.prisma.shopOrder.findMany({
      where: { shopId: shop.id, order: { paymentStatus: 'SUCCEEDED' } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        order: { select: { number: true, currency: true, address: true } },
        items: { select: ITEM_SELECT },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      orderNumber: r.order.number,
      createdAt: r.createdAt.toISOString(),
      fulfillmentStatus: r.fulfillmentStatus,
      subtotalMinor: r.subtotalMinor,
      deliveryMinor: r.deliveryMinor,
      totalMinor: r.totalMinor,
      currency: r.order.currency,
      address: r.order.address as AddressLike,
      items: r.items.map(itemView),
    }));
  }

  /** Moves a shop order one step forward: packing → shipped → delivered. */
  async advance(userId: string, shopOrderId: string): Promise<void> {
    const shop = await this.shopOf(userId);
    const current = await this.prisma.shopOrder.findFirst({
      where: {
        id: shopOrderId,
        shopId: shop.id,
        order: { paymentStatus: 'SUCCEEDED' },
      },
      select: { fulfillmentStatus: true },
    });
    if (!current) throw new NotFoundException();
    const next: FulfillmentStatus | undefined =
      NEXT_FULFILLMENT[current.fulfillmentStatus];
    if (!next) throw new ConflictException({ code: 'INVALID_STATE' });

    // Guarded by the status we read, so two clicks cannot skip a step.
    const { count } = await this.prisma.shopOrder.updateMany({
      where: { id: shopOrderId, fulfillmentStatus: current.fulfillmentStatus },
      data: { fulfillmentStatus: next },
    });
    if (count === 0) throw new ConflictException({ code: 'INVALID_STATE' });
  }

  private async shopOf(userId: string) {
    const shop = await this.prisma.shop.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    });
    if (!shop) throw new ForbiddenException({ code: 'NO_SHOP' });
    return shop;
  }

  /** Nothing changed: no such order, or it is not in the state the action needs. */
  private async explain(
    userId: string,
    id: string,
    db: Pick<PrismaService, 'order'> = this.prisma,
  ): Promise<never> {
    const order = await db.order.findFirst({
      where: { id, userId },
      select: { paymentStatus: true },
    });
    if (!order) throw new NotFoundException();
    throw new ConflictException({
      code: 'INVALID_STATE',
      paymentStatus: order.paymentStatus,
    });
  }
}

function itemView(i: ItemRow): OrderItemView {
  return {
    id: i.id,
    productSlug: i.productSlug,
    name: asLocalized(i.name),
    options: asOptions(i.options),
    imageUrl: i.imageUrl,
    unitPriceMinor: i.unitPriceMinor,
    quantity: i.quantity,
    lineTotalMinor: i.lineTotalMinor,
  };
}
