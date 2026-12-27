import {
  NEXT_FULFILLMENT,
  returnDeadline,
  UNPAID_ORDER_TTL_MINUTES,
  unpaidOrderExpiry,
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
import { OrderEmails } from './order-emails.js';

export const ITEM_SELECT = {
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

export const ORDER_INCLUDE = {
  shopOrders: {
    orderBy: { createdAt: 'asc' },
    include: {
      shop: { select: { id: true, slug: true, name: true } },
      items: { select: ITEM_SELECT },
    },
  },
} as const satisfies Prisma.OrderInclude;

type OrderWithShops = Prisma.OrderGetPayload<{
  include: typeof ORDER_INCLUDE;
}>;

/** How many stale unpaid orders one sweep cancels. The next sweep takes the rest. */
const EXPIRE_BATCH = 100;

/** Customer orders (spec S5 confirmation, U-area order list) and the seller's side of them (M3). */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly emails: OrderEmails,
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
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException();
    return orderView(order);
  }

  /**
   * Development stand-in for the card step: marks the order paid. Switched off in production
   * (ALLOW_TEST_PAYMENTS) and replaced by Stripe, where only a verified webhook may do this.
   * An order that waited longer than the unpaid limit is cancelled instead (409 EXPIRED).
   */
  async testPay(userId: string, id: string): Promise<void> {
    const enabled =
      this.config.get('ALLOW_TEST_PAYMENTS', { infer: true }) ??
      (this.config.get('NODE_ENV', { infer: true }) !== 'production'
        ? 'true'
        : 'false');
    if (enabled !== 'true') throw new ForbiddenException({ code: 'DISABLED' });

    const { count } = await this.prisma.order.updateMany({
      where: {
        id,
        userId,
        paymentStatus: 'REQUIRES_PAYMENT',
        createdAt: { gte: unpaidCutoff(new Date()) },
      },
      data: { paymentStatus: 'SUCCEEDED', paidAt: new Date() },
    });
    if (count === 0) {
      const order = await this.prisma.order.findFirst({
        where: { id, userId },
        select: { paymentStatus: true },
      });
      if (!order) throw new NotFoundException();
      if (order.paymentStatus === 'REQUIRES_PAYMENT') {
        // Still unpaid, so it can only be too old: cancel it now and give the stock back.
        await this.expireUnpaid();
        throw new ConflictException({ code: 'EXPIRED' });
      }
      throw new ConflictException({
        code: 'INVALID_STATE',
        paymentStatus: order.paymentStatus,
      });
    }
    void this.emails.orderPaid(id);
  }

  /** Cancels an order that has not been paid and gives its stock back. */
  async cancelUnpaid(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (!(await this.release(tx, id, { userId }))) {
        return this.explain(userId, id, tx);
      }
    });
  }

  /**
   * Cancels every order that waited for payment longer than the limit and puts its stock
   * back on sale. Safe to run from several API instances at once: each order is claimed
   * with a conditional update, so its stock is returned exactly once.
   * Returns how many orders it cancelled.
   */
  async expireUnpaid(now: Date = new Date()): Promise<number> {
    const cutoff = unpaidCutoff(now);
    const stale = await this.prisma.order.findMany({
      where: { paymentStatus: 'REQUIRES_PAYMENT', createdAt: { lt: cutoff } },
      orderBy: { createdAt: 'asc' },
      take: EXPIRE_BATCH,
      select: { id: true },
    });
    let cancelled = 0;
    for (const { id } of stale) {
      const done = await this.prisma.$transaction((tx) =>
        this.release(tx, id, { createdAt: { lt: cutoff } }),
      );
      if (done) cancelled += 1;
    }
    return cancelled;
  }

  /**
   * Claims an unpaid order (still REQUIRES_PAYMENT, plus `extra`), cancels it and returns its
   * items to stock. False when the order is not in that state, so nothing was touched.
   */
  private async release(
    tx: Prisma.TransactionClient,
    id: string,
    extra: Prisma.OrderWhereInput,
  ): Promise<boolean> {
    const { count } = await tx.order.updateMany({
      where: { id, paymentStatus: 'REQUIRES_PAYMENT', ...extra },
      data: { paymentStatus: 'CANCELED' },
    });
    if (count === 0) return false;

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
    return true;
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
        items: { select: { ...ITEM_SELECT, commissionMinor: true } },
        returnRequests: {
          where: { status: 'REFUNDED' },
          select: { refundMinor: true, commissionReversedMinor: true },
        },
      },
    });
    return rows.map((r) => ({
      ...sellerMoney(r),
      cancelReason: r.cancelReason ?? null,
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
      data: {
        fulfillmentStatus: next,
        ...(next === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
      },
    });
    if (count === 0) throw new ConflictException({ code: 'INVALID_STATE' });
    void this.emails.shopOrderMoved(shopOrderId, next);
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

/** Orders placed before this moment are too old to be paid. */
export function unpaidCutoff(now: Date): Date {
  return new Date(now.getTime() - UNPAID_ORDER_TTL_MINUTES * 60_000);
}

/** What ECO keeps and what the shop earns from its part of an order (M2). */
export function sellerMoney(r: {
  fulfillmentStatus: FulfillmentStatus;
  totalMinor: number;
  items: { commissionMinor?: number }[];
  returnRequests?: { refundMinor: number; commissionReversedMinor: number }[];
}) {
  if (r.fulfillmentStatus === 'CANCELED') {
    return { commissionMinor: 0, earningsMinor: 0 };
  }
  const returns = r.returnRequests ?? [];
  const commissionMinor =
    r.items.reduce((sum, i) => sum + (i.commissionMinor ?? 0), 0) -
    returns.reduce((sum, x) => sum + x.commissionReversedMinor, 0);
  const refunded = returns.reduce((sum, x) => sum + x.refundMinor, 0);
  return {
    commissionMinor,
    earningsMinor: r.totalMinor - refunded - commissionMinor,
  };
}

/** The receipt as the customer (or staff) sees it. */
export function orderView(order: OrderWithShops): OrderView {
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
    expiresAt:
      order.paymentStatus === 'REQUIRES_PAYMENT'
        ? unpaidOrderExpiry(order.createdAt).toISOString()
        : null,
    shopOrders: order.shopOrders.map((s) => ({
      id: s.id,
      shop: s.shop,
      fulfillmentStatus: s.fulfillmentStatus,
      subtotalMinor: s.subtotalMinor,
      deliveryMinor: s.deliveryMinor,
      totalMinor: s.totalMinor,
      items: s.items.map(itemView),
      cancelReason: s.cancelReason ?? null,
      returnableUntil:
        s.fulfillmentStatus === 'DELIVERED' && s.deliveredAt
          ? returnDeadline(s.deliveredAt).toISOString()
          : null,
    })),
  };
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
