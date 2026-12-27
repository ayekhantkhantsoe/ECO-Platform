import { randomBytes } from 'node:crypto';

import {
  RETURNS_PAGE_LIMIT,
  USED_RETURN_STATUSES,
  commissionReversal,
  money,
  returnDeadline,
  returnRefundMinor,
  returnShippingPayer,
  type CreateReturnInput,
  type ReturnOptions,
  type ReturnReason,
  type ReturnStatus,
  type ReturnView,
} from '@eco/shared';
import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { asLocalized, asOptions } from '../catalog/catalog.service.js';
import { ITEM_SELECT } from '../orders/orders.service.js';
import {
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from '../payments/payment-provider.js';
import { ReturnEmails } from './return-emails.js';

const RETURN_INCLUDE = {
  shop: { select: { id: true, slug: true, name: true } },
  user: { select: { fullName: true, email: true } },
  shopOrder: {
    select: {
      order: {
        select: { id: true, number: true, currency: true },
      },
    },
  },
  items: {
    orderBy: { id: 'asc' },
    include: {
      orderItem: {
        select: { ...ITEM_SELECT, variantId: true, commissionMinor: true },
      },
    },
  },
} as const satisfies Prisma.ReturnRequestInclude;

type ReturnRow = Prisma.ReturnRequestGetPayload<{
  include: typeof RETURN_INCLUDE;
}>;

/** What a seller or staff member may do with a return, and from which status. */
type Step = {
  from: ReturnStatus[];
  to: ReturnStatus;
};

/**
 * Returns and refunds (decision M8). The customer asks, the shop approves, rejects and confirms
 * the items came back, and the refund goes out through the payment provider when they did.
 * A rejected return can be escalated; ECO staff then decide. Every move is one guarded update
 * from the status that was read, so two clicks (or two people) never apply twice.
 */
@Injectable()
export class ReturnsService {
  private readonly log = new Logger(ReturnsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: ReturnEmails,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  // ---- customer ----

  /** What can still be returned from one shop's part of an order. */
  async options(userId: string, shopOrderId: string): Promise<ReturnOptions> {
    const shopOrder = await this.returnableShopOrder(userId, shopOrderId);
    const used = await this.usedQuantities(
      this.prisma,
      shopOrder.items.map((i) => i.id),
    );
    return {
      shopOrderId: shopOrder.id,
      order: { id: shopOrder.order.id, number: shopOrder.order.number },
      shop: shopOrder.shop,
      currency: shopOrder.order.currency,
      deadline: returnDeadline(shopOrder.deliveredAt!).toISOString(),
      deliveryMinor: shopOrder.deliveryMinor,
      items: shopOrder.items.map((i) => ({
        orderItemId: i.id,
        name: asLocalized(i.name),
        options: asOptions(i.options),
        imageUrl: i.imageUrl,
        unitPriceMinor: i.unitPriceMinor,
        ordered: i.quantity,
        available: i.quantity - (used.get(i.id) ?? 0),
      })),
    };
  }

  async create(userId: string, input: CreateReturnInput): Promise<ReturnView> {
    const shopOrder = await this.returnableShopOrder(userId, input.shopOrderId);
    const chosen = new Map<string, number>();
    for (const line of input.items) {
      if (chosen.has(line.orderItemId)) {
        throw new ConflictException({ code: 'INVALID_ITEMS' });
      }
      chosen.set(line.orderItemId, line.quantity);
    }
    const byId = new Map(shopOrder.items.map((i) => [i.id, i]));
    for (const id of chosen.keys()) {
      if (!byId.has(id)) throw new ConflictException({ code: 'INVALID_ITEMS' });
    }

    const created = await this.prisma
      .$transaction(
        async (tx) => {
          // Serializable: two requests for the same item cannot both use its last unit.
          const used = await this.usedQuantities(tx, [...chosen.keys()]);
          for (const [id, quantity] of chosen) {
            const available = byId.get(id)!.quantity - (used.get(id) ?? 0);
            if (quantity > available) {
              throw new ConflictException({ code: 'QUANTITY_UNAVAILABLE' });
            }
          }
          const returnsEverything = shopOrder.items.every((i) => {
            const taken = (used.get(i.id) ?? 0) + (chosen.get(i.id) ?? 0);
            return taken === i.quantity;
          });
          const refundMinor = returnRefundMinor({
            lines: [...chosen].map(([id, quantity]) => ({
              unitPriceMinor: byId.get(id)!.unitPriceMinor,
              quantity,
            })),
            deliveryMinor: shopOrder.deliveryMinor,
            reason: input.reason,
            returnsEverything,
          });
          return tx.returnRequest.create({
            data: {
              number: returnNumber(),
              shopOrderId: shopOrder.id,
              userId,
              shopId: shopOrder.shopId,
              reason: input.reason,
              note: input.note,
              refundMinor,
              items: {
                create: [...chosen].map(([orderItemId, quantity]) => ({
                  orderItemId,
                  quantity,
                })),
              },
            },
            select: { id: true },
          });
        },
        { isolationLevel: 'Serializable' },
      )
      .catch((error: unknown) => {
        if (isSerializationFailure(error)) {
          throw new ConflictException({ code: 'QUANTITY_UNAVAILABLE' });
        }
        throw error;
      });

    void this.emails.toShop(created.id, 'REQUESTED');
    return this.view(await this.mustFind({ id: created.id }));
  }

  async list(userId: string): Promise<ReturnView[]> {
    const rows = await this.prisma.returnRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: RETURNS_PAGE_LIMIT,
      include: RETURN_INCLUDE,
    });
    return rows.map((r) => this.view(r));
  }

  async get(userId: string, id: string): Promise<ReturnView> {
    return this.view(await this.mustFind({ id, userId }));
  }

  /** The customer takes the request back before the item is received. */
  async cancel(userId: string, id: string): Promise<ReturnView> {
    await this.move(
      { id, userId },
      { from: ['REQUESTED', 'APPROVED'], to: 'CANCELED' },
      {},
    );
    return this.get(userId, id);
  }

  /** The customer disagrees with a rejection; staff decide. */
  async dispute(userId: string, id: string, note: string): Promise<ReturnView> {
    const found = await this.prisma.returnRequest.findFirst({
      where: { id, userId },
      select: { shopOrder: { select: { paidOutAt: true } } },
    });
    if (found?.shopOrder?.paidOutAt) {
      // The money has already gone to the shop; this needs a person (see /help).
      throw new ConflictException({ code: 'PAID_OUT' });
    }
    await this.move(
      { id, userId },
      { from: ['REJECTED'], to: 'DISPUTED' },
      { disputeNote: note },
    );
    void this.emails.toShop(id, 'DISPUTED');
    return this.get(userId, id);
  }

  // ---- seller ----

  async listForShop(
    userId: string,
    status?: ReturnStatus,
  ): Promise<ReturnView[]> {
    const shop = await this.shopOf(userId);
    const rows = await this.prisma.returnRequest.findMany({
      where: { shopId: shop.id, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      take: RETURNS_PAGE_LIMIT,
      include: RETURN_INCLUDE,
    });
    return rows.map((r) => this.view(r));
  }

  async getForShop(userId: string, id: string): Promise<ReturnView> {
    const shop = await this.shopOf(userId);
    return this.view(await this.mustFind({ id, shopId: shop.id }));
  }

  async approve(userId: string, id: string, note?: string) {
    const shop = await this.shopOf(userId);
    await this.move(
      { id, shopId: shop.id },
      { from: ['REQUESTED'], to: 'APPROVED' },
      note ? { sellerNote: note } : {},
    );
    void this.emails.toCustomer(id, 'APPROVED');
    return this.getForShop(userId, id);
  }

  async reject(userId: string, id: string, note: string) {
    const shop = await this.shopOf(userId);
    await this.move(
      { id, shopId: shop.id },
      { from: ['REQUESTED'], to: 'REJECTED' },
      { sellerNote: note },
    );
    void this.emails.toCustomer(id, 'REJECTED');
    return this.getForShop(userId, id);
  }

  /** The shop has the items back: pay the customer. */
  async received(userId: string, id: string, restock = false) {
    const shop = await this.shopOf(userId);
    await this.refund({ id, shopId: shop.id }, ['APPROVED'], {}, restock);
    return this.getForShop(userId, id);
  }

  // ---- staff ----

  async listAll(status?: ReturnStatus): Promise<ReturnView[]> {
    const rows = await this.prisma.returnRequest.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: RETURNS_PAGE_LIMIT,
      include: RETURN_INCLUDE,
    });
    return rows.map((r) => this.view(r));
  }

  async getAny(id: string): Promise<ReturnView> {
    return this.view(await this.mustFind({ id }));
  }

  /** Staff settle a disputed return: pay the customer, or uphold the shop's rejection. */
  async resolve(id: string, decision: 'REFUND' | 'UPHOLD', note: string) {
    if (decision === 'REFUND') {
      await this.refund({ id }, ['DISPUTED'], { staffNote: note });
    } else {
      await this.move(
        { id },
        { from: ['DISPUTED'], to: 'CLOSED' },
        { staffNote: note },
      );
      void this.emails.toCustomer(id, 'CLOSED');
    }
    return this.getAny(id);
  }

  // ---- internals ----

  /**
   * Sends the money back, then marks the return refunded. The provider call comes first and
   * carries a per-return idempotency key, so retrying after a failure can never refund twice.
   * Orders paid with the test payment have no provider payment: nothing was charged, so the
   * return is recorded as refunded without calling the provider.
   */
  private async refund(
    where: Prisma.ReturnRequestWhereInput,
    from: ReturnStatus[],
    extra: Prisma.ReturnRequestUpdateManyMutationInput,
    restock = false,
  ) {
    const row = await this.mustFind(where);
    if (!from.includes(row.status)) {
      throw new ConflictException({ code: 'INVALID_STATE' });
    }
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: row.shopOrder.order.id },
      select: { providerPaymentId: true, currency: true },
    });

    let providerRefundId: string | null = null;
    if (order.providerPaymentId && row.refundMinor > 0) {
      try {
        const result = await this.provider.refund({
          providerPaymentId: order.providerPaymentId,
          amount: money(row.refundMinor, order.currency),
          idempotencyKey: `return-${row.id}`,
        });
        providerRefundId = result.providerRefundId;
      } catch (error) {
        this.log.error(
          `Refund for return ${row.number} failed`,
          error instanceof Error ? error.message : 'unknown error',
        );
        throw new BadGatewayException({ code: 'REFUND_FAILED' });
      }
    }

    const commissionReversedMinor = await this.commissionToReverse(row);
    // The status change and the restock succeed or fail together, so stock is added once.
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.returnRequest.updateMany({
        where: { id: row.id, status: row.status },
        data: {
          ...extra,
          status: 'REFUNDED',
          refundedAt: new Date(),
          providerRefundId,
          commissionReversedMinor,
          restocked: restock,
        },
      });
      if (count === 0) throw new ConflictException({ code: 'INVALID_STATE' });
      if (!restock) return;
      for (const item of row.items) {
        const variantId = item.orderItem.variantId;
        // A variant the seller deleted meanwhile has nothing to restock.
        if (!variantId) continue;
        await tx.productVariant.updateMany({
          where: { id: variantId },
          data: { stock: { increment: item.quantity } },
        });
      }
    });
    void this.emails.toCustomer(row.id, 'REFUNDED');
  }

  /** ECO's share of this refund: in proportion to the units of each line coming back (M2). */
  private async commissionToReverse(row: ReturnRow): Promise<number> {
    const earlier = await this.prisma.returnItem.groupBy({
      by: ['orderItemId'],
      where: {
        orderItemId: { in: row.items.map((i) => i.orderItemId) },
        return: { status: 'REFUNDED' },
      },
      _sum: { quantity: true },
    });
    const returned = new Map(
      earlier.map((r) => [r.orderItemId, r._sum.quantity ?? 0]),
    );
    return row.items.reduce(
      (sum, i) =>
        sum +
        commissionReversal({
          commissionMinor: i.orderItem.commissionMinor,
          ordered: i.orderItem.quantity,
          alreadyReturned: returned.get(i.orderItemId) ?? 0,
          quantity: i.quantity,
        }),
      0,
    );
  }

  /** One guarded status change. 404 when it is not theirs, 409 when it is in the wrong state. */
  private async move(
    where: Prisma.ReturnRequestWhereInput,
    step: Step,
    data: Prisma.ReturnRequestUpdateManyMutationInput,
  ) {
    const { count } = await this.prisma.returnRequest.updateMany({
      where: { ...where, status: { in: step.from } },
      data: { ...data, status: step.to },
    });
    if (count === 1) return;
    const exists = await this.prisma.returnRequest.count({ where });
    if (!exists) throw new NotFoundException();
    throw new ConflictException({ code: 'INVALID_STATE' });
  }

  private async mustFind(where: Prisma.ReturnRequestWhereInput) {
    const row = await this.prisma.returnRequest.findFirst({
      where,
      include: RETURN_INCLUDE,
    });
    if (!row) throw new NotFoundException();
    return row;
  }

  private async shopOf(userId: string) {
    const shop = await this.prisma.shop.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    });
    if (!shop) throw new ForbiddenException({ code: 'NO_SHOP' });
    return shop;
  }

  /** A delivered, paid shop order of this customer that is still inside the return window. */
  private async returnableShopOrder(userId: string, shopOrderId: string) {
    const shopOrder = await this.prisma.shopOrder.findFirst({
      where: { id: shopOrderId, order: { userId } },
      include: {
        shop: { select: { id: true, slug: true, name: true } },
        order: {
          select: {
            id: true,
            number: true,
            currency: true,
            paymentStatus: true,
          },
        },
        items: { select: ITEM_SELECT },
      },
    });
    if (!shopOrder) throw new NotFoundException();
    if (
      shopOrder.order.paymentStatus !== 'SUCCEEDED' ||
      shopOrder.fulfillmentStatus !== 'DELIVERED' ||
      !shopOrder.deliveredAt
    ) {
      throw new ConflictException({ code: 'NOT_DELIVERED' });
    }
    if (returnDeadline(shopOrder.deliveredAt).getTime() < Date.now()) {
      throw new ConflictException({ code: 'WINDOW_CLOSED' });
    }
    return shopOrder;
  }

  /** Units of each item already taken by returns that are open or refunded. */
  private async usedQuantities(
    db: Pick<PrismaService, 'returnItem'>,
    orderItemIds: string[],
  ): Promise<Map<string, number>> {
    const rows = await db.returnItem.groupBy({
      by: ['orderItemId'],
      where: {
        orderItemId: { in: orderItemIds },
        return: { status: { in: [...USED_RETURN_STATUSES] } },
      },
      _sum: { quantity: true },
    });
    return new Map(rows.map((r) => [r.orderItemId, r._sum.quantity ?? 0]));
  }

  private view(r: ReturnRow): ReturnView {
    return {
      id: r.id,
      number: r.number,
      status: r.status,
      reason: r.reason,
      returnShippingBy: returnShippingPayer(r.reason as ReturnReason),
      note: r.note,
      sellerNote: r.sellerNote,
      disputeNote: r.disputeNote,
      staffNote: r.staffNote,
      currency: r.shopOrder.order.currency,
      refundMinor: r.refundMinor,
      refundedAt: r.refundedAt?.toISOString() ?? null,
      refundedToCard: r.providerRefundId !== null,
      restocked: r.restocked,
      order: { id: r.shopOrder.order.id, number: r.shopOrder.order.number },
      shopOrderId: r.shopOrderId,
      shop: r.shop,
      customer: { fullName: r.user.fullName, email: r.user.email },
      items: r.items.map((i) => ({
        orderItemId: i.orderItemId,
        name: asLocalized(i.orderItem.name),
        options: asOptions(i.orderItem.options),
        imageUrl: i.orderItem.imageUrl,
        unitPriceMinor: i.orderItem.unitPriceMinor,
        quantity: i.quantity,
      })),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}

function returnNumber(): string {
  return `RET-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function isSerializationFailure(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2034'
  );
}
