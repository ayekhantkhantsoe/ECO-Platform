import {
  COMMISSION_RATE_BPS,
  commissionFor,
  isDeliveryCountry,
  MAX_OPEN_REQUESTS,
  MIN_CHARGE_MINOR,
  QUOTE_TTL_HOURS,
  type CreateRequestInput,
  type PaymentStatus,
  type QuotedItem,
  type QuoteStatus,
  type QuoteView,
  type RequestDraft,
  type RequestedItem,
  type RequestMessageInput,
  type RequestRow,
  type RequestView,
  type SendQuoteInput,
} from '@eco/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { asLocalized, asOptions } from '../catalog/catalog.service.js';
import { orderNumber, snapshot } from '../checkout/checkout.service.js';
import { ConversationEmails } from './conversation-emails.js';

const LIST_LIMIT = 100;

const VARIANT_SELECT = {
  id: true,
  sku: true,
  options: true,
  priceMinor: true,
  stock: true,
  product: {
    select: {
      slug: true,
      name: true,
      images: true,
      status: true,
      hiddenAt: true,
      shop: {
        select: { id: true, name: true, status: true, ownerId: true },
      },
    },
  },
} as const;

const THREAD_INCLUDE = {
  shop: { select: { name: true, slug: true } },
  user: { select: { fullName: true } },
  messages: { orderBy: { createdAt: 'asc' as const } },
  quotes: {
    orderBy: { version: 'asc' as const },
    include: { order: { select: { paymentStatus: true } } },
  },
};

type Lines = { variantId: string; quantity: number }[];

/**
 * The chat between a customer and one shop, and the shop's quotes (spec §3, S4). A quote is
 * never edited, and accepting one makes an ordinary unpaid order, so paying, stock, returns,
 * commission and payouts work as for any other order.
 */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: ConversationEmails,
  ) {}

  // ---- customer ----

  /** What a request from a product page, or from one shop's lines in the bag, would contain. */
  async draft(
    userId: string,
    from: { variantId?: string; quantity?: number; shopSlug?: string },
  ): Promise<RequestDraft> {
    let lines: Lines = [];
    if (from.variantId) {
      lines = [{ variantId: from.variantId, quantity: from.quantity ?? 1 }];
    } else if (from.shopSlug) {
      lines = await this.prisma.cartItem.findMany({
        where: {
          cart: { userId },
          savedForLater: false,
          variant: { product: { shop: { slug: from.shopSlug } } },
        },
        orderBy: { createdAt: 'asc' },
        take: 10,
        select: { variantId: true, quantity: true },
      });
    }
    const { items, shop } = await this.resolve(userId, lines);
    return {
      type: from.variantId ? 'NEGOTIATION' : 'BUNDLE_OFFER',
      shopName: shop.name,
      items,
    };
  }

  /** Errors: 409 UNAVAILABLE | OWN_PRODUCT | MIXED_SHOPS | TOO_MANY. */
  async create(
    userId: string,
    input: CreateRequestInput,
  ): Promise<{ id: string }> {
    const open = await this.prisma.requestThread.count({
      where: { userId, status: { in: ['AWAITING_SHOP', 'AWAITING_CUSTOMER'] } },
    });
    if (open >= MAX_OPEN_REQUESTS) {
      throw new ConflictException({ code: 'TOO_MANY' });
    }
    const { items, shop } = await this.resolve(userId, input.items);
    const thread = await this.prisma.requestThread.create({
      data: {
        number: `REQ-${randomBytes(4).toString('hex').toUpperCase()}`,
        type: input.type,
        userId,
        shopId: shop.id,
        items: items as unknown as Prisma.InputJsonValue,
        messages: {
          create: {
            from: 'CUSTOMER',
            body: input.message,
            proposalMinor: input.proposalMinor,
          },
        },
      },
      select: { id: true },
    });
    void this.emails.toShop(thread.id);
    return thread;
  }

  list(userId: string): Promise<RequestRow[]> {
    return this.rows({ userId });
  }

  get(userId: string, id: string): Promise<RequestView> {
    return this.view({ id, userId });
  }

  async reply(
    userId: string,
    id: string,
    input: RequestMessageInput,
  ): Promise<RequestView> {
    await this.prisma.$transaction(async (tx) => {
      await this.post(tx, { id, userId }, 'CUSTOMER', input);
      if (input.proposalMinor !== null) {
        // A counter-offer turns down what was on the table (spec §3).
        await tx.quote.updateMany({
          where: { threadId: id, status: 'SENT' },
          data: { status: 'REJECTED' },
        });
      }
    });
    void this.emails.toShop(id);
    return this.get(userId, id);
  }

  async close(userId: string, id: string): Promise<RequestView> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.requestThread.updateMany({
        where: { id, userId },
        data: { status: 'CLOSED' },
      });
      if (count === 0) throw new NotFoundException();
      await tx.quote.updateMany({
        where: { threadId: id, status: 'SENT' },
        data: { status: 'WITHDRAWN' },
      });
    });
    return this.get(userId, id);
  }

  /**
   * Takes the stock and makes the order, once. The customer then pays like any order.
   * Errors: 404, 409 QUOTE_UNAVAILABLE | UNAVAILABLE | NOT_DELIVERABLE.
   */
  async accept(
    userId: string,
    id: string,
    version: number,
    addressId: string,
  ): Promise<{ orderId: string }> {
    const quote = await this.prisma.quote.findFirst({
      where: { threadId: id, version, thread: { userId } },
      include: { thread: { select: { shopId: true } } },
    });
    if (!quote) throw new NotFoundException();
    // Pressing the button twice leads to the same order.
    if (quote.orderId) return { orderId: quote.orderId };

    const address = await this.prisma.address.findFirst({
      where: { id: addressId, userId },
    });
    if (!address) throw new NotFoundException();
    if (!isDeliveryCountry(address.countryCode)) {
      throw new ConflictException({ code: 'NOT_DELIVERABLE' });
    }
    const items = quote.items as unknown as QuotedItem[];

    const orderId = await this.prisma.$transaction(async (tx) => {
      // Writing the thread first locks it, so accepting and re-quoting cannot overlap.
      await tx.requestThread.update({
        where: { id },
        data: { status: 'RESOLVED' },
      });
      const claimed = await tx.quote.updateMany({
        where: { id: quote.id, status: 'SENT', expiresAt: { gt: new Date() } },
        data: { status: 'ACCEPTED' },
      });
      if (claimed.count === 0) {
        throw new ConflictException({ code: 'QUOTE_UNAVAILABLE' });
      }
      for (const item of items) {
        const { count } = await tx.productVariant.updateMany({
          where: {
            id: item.variantId,
            stock: { gte: item.quantity },
            product: {
              status: 'ACTIVE',
              hiddenAt: null,
              shop: { status: 'ACTIVE' },
            },
          },
          data: { stock: { decrement: item.quantity } },
        });
        if (count === 0) throw new ConflictException({ code: 'UNAVAILABLE' });
      }
      const order = await tx.order.create({
        data: {
          number: orderNumber(),
          userId,
          currency: quote.currency,
          subtotalMinor: quote.itemsMinor,
          deliveryMinor: quote.deliveryMinor,
          totalMinor: quote.totalMinor,
          vatMinor: Math.round((quote.totalMinor * 5) / 105),
          address: snapshot(address),
          idempotencyKey: `quote-${quote.id}`,
          shopOrders: {
            create: {
              shopId: quote.thread.shopId,
              subtotalMinor: quote.itemsMinor,
              deliveryMinor: quote.deliveryMinor,
              totalMinor: quote.totalMinor,
              items: {
                create: items.map((i) => ({
                  variantId: i.variantId,
                  productSlug: i.productSlug,
                  name: i.name,
                  options: i.options,
                  sku: i.sku,
                  imageUrl: i.imageUrl,
                  unitPriceMinor: i.unitPriceMinor,
                  quantity: i.quantity,
                  lineTotalMinor: i.unitPriceMinor * i.quantity,
                  commissionRateBps: COMMISSION_RATE_BPS,
                  commissionMinor: commissionFor(i.unitPriceMinor * i.quantity),
                })),
              },
            },
          },
        },
        select: { id: true },
      });
      await tx.quote.update({
        where: { id: quote.id },
        data: { orderId: order.id },
      });
      return order.id;
    });
    return { orderId };
  }

  // ---- seller ----

  async listForShop(userId: string): Promise<RequestRow[]> {
    return this.rows({ shopId: await this.shopOf(userId) });
  }

  async getForShop(userId: string, id: string): Promise<RequestView> {
    return this.view({ id, shopId: await this.shopOf(userId) });
  }

  async replyForShop(
    userId: string,
    id: string,
    input: RequestMessageInput,
  ): Promise<RequestView> {
    const shopId = await this.shopOf(userId);
    await this.prisma.$transaction((tx) =>
      this.post(tx, { id, shopId }, 'SHOP', {
        body: input.body,
        proposalMinor: null,
      }),
    );
    void this.emails.toCustomer(id, 'MESSAGE');
    return this.view({ id, shopId });
  }

  /** A new version; older open ones stop being acceptable. Errors: 409 CLOSED | ALREADY_ACCEPTED. */
  async quote(
    userId: string,
    id: string,
    input: SendQuoteInput,
  ): Promise<RequestView> {
    const shopId = await this.shopOf(userId);
    const thread = await this.prisma.requestThread.findFirst({
      where: { id, shopId },
      include: {
        quotes: {
          select: {
            version: true,
            status: true,
            order: { select: { paymentStatus: true } },
          },
        },
      },
    });
    if (!thread) throw new NotFoundException();
    if (thread.status === 'CLOSED') {
      throw new ConflictException({ code: 'CLOSED' });
    }
    // An accepted quote stands while its order can still be, or has been, paid.
    if (
      thread.quotes.some(
        (q) => q.status === 'ACCEPTED' && q.order?.paymentStatus !== 'CANCELED',
      )
    ) {
      throw new ConflictException({ code: 'ALREADY_ACCEPTED' });
    }
    const requested = thread.items as unknown as RequestedItem[];
    if (input.unitPricesMinor.length !== requested.length) {
      throw new BadRequestException({ code: 'INVALID_ITEMS' });
    }
    const items: QuotedItem[] = requested.map((item, i) => ({
      ...item,
      unitPriceMinor: input.unitPricesMinor[i]!,
    }));
    const itemsMinor = items.reduce(
      (sum, i) => sum + i.unitPriceMinor * i.quantity,
      0,
    );
    const totalMinor = itemsMinor + input.deliveryMinor;
    if (totalMinor < MIN_CHARGE_MINOR.AED) {
      throw new BadRequestException({ code: 'BELOW_MINIMUM' });
    }
    const version = Math.max(0, ...thread.quotes.map((q) => q.version)) + 1;

    await this.prisma.$transaction(async (tx) => {
      // Lock the thread, then look again: it may have been closed or accepted meanwhile.
      const open = await tx.requestThread.updateMany({
        where: { id, status: { not: 'CLOSED' } },
        data: { status: 'AWAITING_CUSTOMER' },
      });
      if (open.count === 0) throw new ConflictException({ code: 'CLOSED' });
      const taken = await tx.quote.count({
        where: {
          threadId: id,
          status: 'ACCEPTED',
          order: { paymentStatus: { not: 'CANCELED' } },
        },
      });
      if (taken > 0) {
        throw new ConflictException({ code: 'ALREADY_ACCEPTED' });
      }
      await tx.quote.updateMany({
        where: { threadId: id, status: 'SENT' },
        data: { status: 'SUPERSEDED' },
      });
      await tx.quote.create({
        data: {
          threadId: id,
          version,
          items: items as unknown as Prisma.InputJsonValue,
          itemsMinor,
          deliveryMinor: input.deliveryMinor,
          totalMinor,
          note: input.note,
          expiresAt: new Date(Date.now() + QUOTE_TTL_HOURS * 3_600_000),
        },
      });
    });
    void this.emails.toCustomer(id, 'QUOTE');
    return this.view({ id, shopId });
  }

  // ---- staff (read only) ----

  listAll(): Promise<RequestRow[]> {
    return this.rows({});
  }

  getAny(id: string): Promise<RequestView> {
    return this.view({ id });
  }

  // ---- shared ----

  private async post(
    tx: Prisma.TransactionClient,
    where: { id: string; userId?: string; shopId?: string },
    from: 'CUSTOMER' | 'SHOP',
    input: RequestMessageInput,
  ) {
    const { count } = await tx.requestThread.updateMany({
      where: { ...where, status: { not: 'CLOSED' } },
      data: {
        status: from === 'CUSTOMER' ? 'AWAITING_SHOP' : 'AWAITING_CUSTOMER',
      },
    });
    if (count === 0) {
      const exists = await tx.requestThread.count({ where });
      if (!exists) throw new NotFoundException();
      throw new ConflictException({ code: 'CLOSED' });
    }
    await tx.requestMessage.create({
      data: {
        threadId: where.id,
        from,
        body: input.body,
        proposalMinor: input.proposalMinor,
      },
    });
  }

  /** Checks the lines can be asked about, and copies what they are now. */
  private async resolve(userId: string, lines: Lines) {
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: lines.map((l) => l.variantId) } },
      select: VARIANT_SELECT,
    });
    const byId = new Map(variants.map((v) => [v.id, v]));
    let shop: (typeof variants)[number]['product']['shop'] | undefined;
    const items: RequestedItem[] = lines.map((line) => {
      const v = byId.get(line.variantId);
      if (
        !v ||
        v.stock < line.quantity ||
        v.product.status !== 'ACTIVE' ||
        v.product.hiddenAt !== null ||
        v.product.shop.status !== 'ACTIVE'
      ) {
        throw new ConflictException({ code: 'UNAVAILABLE' });
      }
      if (v.product.shop.ownerId === userId) {
        throw new ConflictException({ code: 'OWN_PRODUCT' });
      }
      if (shop && shop.id !== v.product.shop.id) {
        throw new ConflictException({ code: 'MIXED_SHOPS' });
      }
      shop = v.product.shop;
      const images = Array.isArray(v.product.images) ? v.product.images : [];
      const cover = images[0] as { url?: unknown } | undefined;
      return {
        variantId: v.id,
        productSlug: v.product.slug,
        name: asLocalized(v.product.name) as Record<string, string>,
        options: asOptions(v.options),
        sku: v.sku,
        imageUrl: typeof cover?.url === 'string' ? cover.url : null,
        listPriceMinor: v.priceMinor,
        quantity: line.quantity,
      };
    });
    if (!shop) throw new ConflictException({ code: 'UNAVAILABLE' });
    return { items, shop };
  }

  private async rows(
    where: Prisma.RequestThreadWhereInput,
  ): Promise<RequestRow[]> {
    const rows = await this.prisma.requestThread.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: LIST_LIMIT,
      include: {
        shop: { select: { name: true } },
        user: { select: { fullName: true } },
      },
    });
    return rows.map(row);
  }

  private async view(
    where: Prisma.RequestThreadWhereInput,
  ): Promise<RequestView> {
    const t = await this.prisma.requestThread.findFirst({
      where,
      include: THREAD_INCLUDE,
    });
    if (!t) throw new NotFoundException();
    const now = new Date();
    return {
      ...row(t),
      shopSlug: t.shop.slug,
      items: t.items as unknown as RequestedItem[],
      messages: t.messages.map((m) => ({
        id: m.id,
        from: m.from,
        body: m.body,
        proposalMinor: m.proposalMinor,
        createdAt: m.createdAt.toISOString(),
      })),
      quotes: t.quotes.map((q): QuoteView => ({
        version: q.version,
        status: quoteStatus(q, now),
        items: q.items as unknown as QuotedItem[],
        itemsMinor: q.itemsMinor,
        deliveryMinor: q.deliveryMinor,
        totalMinor: q.totalMinor,
        note: q.note,
        expiresAt: q.expiresAt.toISOString(),
        orderId: q.orderId,
        createdAt: q.createdAt.toISOString(),
      })),
    };
  }

  private async shopOf(userId: string): Promise<string> {
    const shop = await this.prisma.shop.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    });
    if (!shop) throw new ForbiddenException({ code: 'NO_SHOP' });
    return shop.id;
  }
}

/** Time and the order decide what a stored status means now. */
export function quoteStatus(
  q: {
    status: QuoteStatus;
    expiresAt: Date;
    order?: { paymentStatus: PaymentStatus } | null;
  },
  now: Date,
): QuoteStatus {
  if (q.status === 'SENT' && q.expiresAt <= now) return 'EXPIRED';
  if (q.status === 'ACCEPTED') {
    if (q.order?.paymentStatus === 'SUCCEEDED') return 'PAID';
    if (q.order?.paymentStatus === 'CANCELED') return 'EXPIRED';
  }
  return q.status;
}

function row(t: {
  id: string;
  number: string;
  type: RequestRow['type'];
  status: RequestRow['status'];
  updatedAt: Date;
  shop: { name: string };
  user: { fullName: string | null };
}): RequestRow {
  return {
    id: t.id,
    number: t.number,
    type: t.type,
    status: t.status,
    shopName: t.shop.name,
    customerName: t.user.fullName,
    updatedAt: t.updatedAt.toISOString(),
  };
}
