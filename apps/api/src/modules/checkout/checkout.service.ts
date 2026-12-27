import {
  COMMISSION_RATE_BPS,
  commissionFor,
  deliveryFeeFor,
  isDeliveryCountry,
  MIN_CHARGE_MINOR,
  type CheckoutGroup,
  type CheckoutInput,
  type CheckoutLine,
  type CheckoutSummary,
} from '@eco/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { asLocalized, asOptions } from '../catalog/catalog.service.js';

const UNIQUE_VIOLATION = 'P2002';
/** UAE VAT is 5% and prices include it: VAT = total × 5 / 105. */
const VAT_NUMERATOR = 5;
const VAT_DENOMINATOR = 105;

const CART_SELECT = {
  quantity: true,
  variant: {
    select: {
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
            select: {
              id: true,
              slug: true,
              name: true,
              status: true,
              ownerId: true,
              deliveryFeeMinor: true,
              freeDeliveryOverMinor: true,
            },
          },
        },
      },
    },
  },
} as const;

type CartRow = Prisma.CartItemGetPayload<{ select: typeof CART_SELECT }>;
/** The order needs the SKU for its receipt copy; the review panel does not. */
type Line = CheckoutLine & { sku: string };
type Group = Omit<CheckoutGroup, 'lines'> & { lines: Line[] };
type Built = Omit<CheckoutSummary, 'groups'> & { groups: Group[] };

/**
 * Turns the bag into an order (spec S5, decisions M3 and M9). The server calculates every
 * amount; the web app only shows them. Stock is taken when the order is placed and given back
 * if an unpaid order is cancelled.
 */
@Injectable()
export class CheckoutService {
  constructor(private readonly prisma: PrismaService) {}

  /** The review panel: per-shop lines, delivery, total, and anything that blocks placing the order. */
  async summary(userId: string): Promise<CheckoutSummary> {
    const built = await this.build(this.prisma, userId);
    return {
      ...built,
      groups: built.groups.map((g) => ({
        ...g,
        lines: g.lines.map(({ sku: _sku, ...line }) => line),
      })),
    };
  }

  /**
   * Places the order. Errors: 409 EMPTY_CART, 409 CART_CHANGED (a line became unavailable),
   * 409 PRICE_CHANGED (total differs from what the customer saw), 409 NOT_DELIVERABLE,
   * 404 (address not theirs).
   */
  async place(
    userId: string,
    input: CheckoutInput,
  ): Promise<{ orderId: string; number: string }> {
    const repeated = await this.existing(userId, input.idempotencyKey);
    if (repeated) return repeated;

    const address = await this.prisma.address.findFirst({
      where: { id: input.addressId, userId },
    });
    if (!address) throw new NotFoundException();
    if (!isDeliveryCountry(address.countryCode)) {
      throw new ConflictException({ code: 'NOT_DELIVERABLE' });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const summary = await this.build(tx, userId);
        if (summary.groups.length === 0) {
          throw new ConflictException({ code: 'EMPTY_CART' });
        }
        if (!summary.canPlace) {
          throw new ConflictException({ code: 'CART_CHANGED' });
        }
        if (summary.totalMinor !== input.expectedTotalMinor) {
          throw new ConflictException({
            code: 'PRICE_CHANGED',
            totalMinor: summary.totalMinor,
          });
        }
        if (summary.totalMinor < MIN_CHARGE_MINOR[summary.currency]) {
          throw new BadRequestException({ code: 'BELOW_MINIMUM' });
        }

        // Take the stock first: a conditional update cannot oversell even if two people check out at once.
        for (const group of summary.groups) {
          for (const line of group.lines) {
            const { count } = await tx.productVariant.updateMany({
              where: { id: line.variantId, stock: { gte: line.quantity } },
              data: { stock: { decrement: line.quantity } },
            });
            if (count === 0) {
              throw new ConflictException({ code: 'CART_CHANGED' });
            }
          }
        }

        const order = await tx.order.create({
          data: {
            number: orderNumber(),
            userId,
            currency: summary.currency,
            subtotalMinor: summary.subtotalMinor,
            deliveryMinor: summary.deliveryMinor,
            totalMinor: summary.totalMinor,
            vatMinor: summary.vatMinor,
            address: snapshot(address),
            idempotencyKey: input.idempotencyKey,
            shopOrders: {
              create: summary.groups.map((g) => ({
                shopId: g.shop.id,
                subtotalMinor: g.subtotalMinor,
                deliveryMinor: g.deliveryMinor,
                totalMinor: g.totalMinor,
                items: {
                  create: g.lines.map((l) => ({
                    variantId: l.variantId,
                    productSlug: l.productSlug,
                    name: l.name as Prisma.InputJsonValue,
                    options: l.options,
                    sku: l.sku,
                    imageUrl: l.imageUrl,
                    unitPriceMinor: l.unitPriceMinor,
                    quantity: l.quantity,
                    lineTotalMinor: l.lineTotalMinor,
                    commissionRateBps: COMMISSION_RATE_BPS,
                    commissionMinor: commissionFor(l.lineTotalMinor),
                  })),
                },
              })),
            },
          },
          select: { id: true, number: true },
        });

        await tx.cartItem.deleteMany({
          where: {
            cart: { userId },
            savedForLater: false,
            variantId: {
              in: summary.groups.flatMap((g) =>
                g.lines.map((l) => l.variantId),
              ),
            },
          },
        });
        return { orderId: order.id, number: order.number };
      });
    } catch (error) {
      // The same attempt sent twice at once: the other request won, answer with its order.
      if (isUniqueViolation(error)) {
        const winner = await this.existing(userId, input.idempotencyKey);
        if (winner) return winner;
      }
      throw error;
    }
  }

  private async existing(userId: string, idempotencyKey: string) {
    const order = await this.prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      select: { id: true, number: true },
    });
    return order ? { orderId: order.id, number: order.number } : null;
  }

  private async build(
    db: Pick<PrismaService, 'cartItem'>,
    userId: string,
  ): Promise<Built> {
    const rows = await db.cartItem.findMany({
      where: { cart: { userId }, savedForLater: false },
      orderBy: { createdAt: 'asc' },
      select: CART_SELECT,
    });

    const groups = new Map<string, Group>();
    const fees = new Map<string, number | null>();
    for (const row of rows) {
      const shop = row.variant.product.shop;
      let group = groups.get(shop.id);
      if (!group) {
        group = {
          shop: { id: shop.id, slug: shop.slug, name: shop.name },
          lines: [],
          subtotalMinor: 0,
          deliveryMinor: 0,
          totalMinor: 0,
          freeDeliveryOverMinor: shop.freeDeliveryOverMinor ?? null,
        };
        fees.set(shop.id, shop.deliveryFeeMinor ?? null);
        groups.set(shop.id, group);
      }
      group.lines.push(toLine(row, userId));
    }

    let canPlace = groups.size > 0;
    for (const group of groups.values()) {
      group.subtotalMinor = group.lines.reduce(
        (sum, l) => sum + l.lineTotalMinor,
        0,
      );
      group.deliveryMinor = deliveryFeeFor(
        {
          deliveryFeeMinor: fees.get(group.shop.id) ?? null,
          freeDeliveryOverMinor: group.freeDeliveryOverMinor,
        },
        group.subtotalMinor,
      );
      group.totalMinor = group.subtotalMinor + group.deliveryMinor;
      if (group.lines.some((l) => l.issue)) canPlace = false;
    }

    const list = [...groups.values()];
    const subtotalMinor = list.reduce((sum, g) => sum + g.subtotalMinor, 0);
    const deliveryMinor = list.reduce((sum, g) => sum + g.deliveryMinor, 0);
    const totalMinor = subtotalMinor + deliveryMinor;
    return {
      currency: 'AED',
      groups: list,
      subtotalMinor,
      deliveryMinor,
      totalMinor,
      vatMinor: Math.round((totalMinor * VAT_NUMERATOR) / VAT_DENOMINATOR),
      canPlace,
    };
  }
}

function toLine(row: CartRow, userId: string): Line {
  const { variant } = row;
  const product = variant.product;
  const sellable =
    product.status === 'ACTIVE' &&
    product.hiddenAt === null &&
    product.shop.status === 'ACTIVE';
  let issue: CheckoutLine['issue'] = null;
  if (!sellable || variant.stock <= 0) issue = 'UNAVAILABLE';
  else if (product.shop.ownerId === userId) issue = 'OWN_PRODUCT';
  else if (variant.stock < row.quantity) issue = 'NOT_ENOUGH_STOCK';

  const images = Array.isArray(product.images) ? product.images : [];
  const cover = images[0] as { url?: unknown } | undefined;
  return {
    variantId: variant.id,
    sku: variant.sku,
    productSlug: product.slug,
    name: asLocalized(product.name),
    options: asOptions(variant.options),
    imageUrl: typeof cover?.url === 'string' ? cover.url : null,
    unitPriceMinor: variant.priceMinor,
    quantity: row.quantity,
    lineTotalMinor: variant.priceMinor * row.quantity,
    issue,
  };
}

/** ECO-3F9A21C4: short, easy to read out, unique by constraint. */
export function orderNumber(): string {
  return `ECO-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export function snapshot(a: {
  recipient: string;
  phone: string;
  countryCode: string;
  line1: string | null;
  line2: string | null;
  area: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  landmark: string | null;
}) {
  return {
    recipient: a.recipient,
    phone: a.phone,
    countryCode: a.countryCode,
    line1: a.line1,
    line2: a.line2,
    area: a.area,
    city: a.city,
    region: a.region,
    postalCode: a.postalCode,
    landmark: a.landmark,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}
