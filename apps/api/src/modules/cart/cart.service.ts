import {
  DEFAULT_CURRENCY,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  money,
  type CartLineInput,
  type CartLineIssue,
  type CartLineView,
  type CartShopGroup,
  type CartView,
  type MergeReport,
  type ProductImage,
} from '@eco/shared';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service.js';
import {
  asLocalized,
  asOptions,
  LOW_STOCK,
  SHOP_REF_SELECT,
  shopRef,
} from '../catalog/catalog.service.js';

/** UAE VAT is 5% and shelf prices include it: VAT = total × 5 / 105. */
const VAT_NUMERATOR = 5;
const VAT_DENOMINATOR = 105;

type Line = {
  variantId: string;
  quantity: number;
  savedForLater: boolean;
  addedPriceMinor?: number | null;
};

const VARIANT_SELECT = {
  id: true,
  options: true,
  priceMinor: true,
  currency: true,
  stock: true,
  product: {
    select: {
      slug: true,
      name: true,
      brand: true,
      images: true,
      status: true,
      shop: { select: { ...SHOP_REF_SELECT, status: true } },
    },
  },
} as const;

/** Status of a product and of its shop (D01a). */
const SELLABLE_SELECT = {
  status: true,
  hiddenAt: true,
  shop: { select: { status: true, ownerId: true } },
} as const;

/** A product can be bought only while both it and its shop are ACTIVE and staff have not hidden it. */
function sellable(product: {
  status: string;
  hiddenAt?: Date | null;
  shop: { status: string };
}): boolean {
  return (
    product.status === 'ACTIVE' &&
    product.hiddenAt == null &&
    product.shop.status === 'ACTIVE'
  );
}

/**
 * The bag (B1–B3, A9). The API is the authority for prices, stock and totals: the web app
 * shows what `view` returns. Nothing here reserves stock — that only happens at payment.
 *
 * Guests keep their bag on the device and ask POST /cart/quote to price it; signed-in
 * customers have one Cart row. On sign-in the guest bag is merged into it (D04).
 */
@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  /** Prices a guest bag without storing anything. */
  quote(lines: CartLineInput[]): Promise<CartView> {
    return this.view(dedupe(lines));
  }

  async get(userId: string): Promise<CartView> {
    return this.view(await this.lines(userId));
  }

  async add(
    userId: string,
    variantId: string,
    quantity: number,
  ): Promise<CartView> {
    const variant = await this.purchasable(variantId, userId);
    const cartId = await this.cartId(userId);
    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_variantId: { cartId, variantId } },
    });

    if (!existing) {
      const count = await this.prisma.cartItem.count({ where: { cartId } });
      if (count >= MAX_CART_LINES) {
        throw new ConflictException({ code: 'CART_FULL', max: MAX_CART_LINES });
      }
    }
    const wanted =
      (existing && !existing.savedForLater ? existing.quantity : 0) + quantity;
    const limit = Math.min(MAX_LINE_QUANTITY, variant.stock);

    await this.prisma.cartItem.upsert({
      where: { cartId_variantId: { cartId, variantId } },
      create: {
        cartId,
        variantId,
        quantity: Math.min(wanted, limit),
        addedPriceMinor: variant.priceMinor,
      },
      update: { quantity: Math.min(wanted, limit), savedForLater: false },
    });
    return this.get(userId);
  }

  async update(
    userId: string,
    variantId: string,
    change: { quantity?: number; savedForLater?: boolean },
  ): Promise<CartView> {
    const cartId = await this.cartId(userId);
    const item = await this.prisma.cartItem.findUnique({
      where: { cartId_variantId: { cartId, variantId } },
      include: { variant: { select: { stock: true } } },
    });
    if (!item) throw new NotFoundException();

    if (change.quantity !== undefined && change.quantity > item.variant.stock) {
      throw new ConflictException({
        code: 'NOT_ENOUGH_STOCK',
        available: Math.max(0, item.variant.stock),
      });
    }
    await this.prisma.cartItem.update({
      where: { id: item.id },
      data: change,
    });
    return this.get(userId);
  }

  async remove(userId: string, variantId: string): Promise<CartView> {
    const cartId = await this.cartId(userId);
    await this.prisma.cartItem.deleteMany({ where: { cartId, variantId } });
    return this.get(userId);
  }

  /**
   * Adds a guest bag to the account bag. The same variant is combined (quantities add up to
   * the line limit); unavailable variants are skipped. Each outcome is reported so the bag
   * can show what changed instead of changing it silently (spec §4 normal purchase, step 4).
   */
  async merge(
    userId: string,
    guestLines: CartLineInput[],
  ): Promise<{ cart: CartView; merge: MergeReport }> {
    const guest = dedupe(guestLines);
    const cartId = await this.cartId(userId);
    const report: MergeReport = { lines: [] };
    if (!guest.length) return { cart: await this.get(userId), merge: report };

    const [variants, existing] = await Promise.all([
      this.prisma.productVariant.findMany({
        where: { id: { in: guest.map((l) => l.variantId) } },
        select: {
          id: true,
          stock: true,
          priceMinor: true,
          product: { select: SELLABLE_SELECT },
        },
      }),
      this.prisma.cartItem.findMany({ where: { cartId } }),
    ]);
    const variantById = new Map(variants.map((v) => [v.id, v]));
    const itemByVariant = new Map(existing.map((i) => [i.variantId, i]));
    let lineCount = existing.length;

    await this.prisma.$transaction(async (tx) => {
      for (const line of guest) {
        const variant = variantById.get(line.variantId);
        if (
          !variant ||
          !sellable(variant.product) ||
          variant.stock <= 0 ||
          variant.product.shop.ownerId === userId
        ) {
          report.lines.push({
            variantId: line.variantId,
            outcome: 'UNAVAILABLE',
            quantity: 0,
          });
          continue;
        }
        const limit = Math.min(MAX_LINE_QUANTITY, variant.stock);
        const item = itemByVariant.get(line.variantId);

        if (item) {
          // Saved-for-later lines don't count; a line active on either side stays active.
          const active = !item.savedForLater || !line.savedForLater;
          const wanted =
            (item.savedForLater ? 0 : item.quantity) +
            (line.savedForLater ? 0 : line.quantity);
          const quantity = Math.max(
            1,
            Math.min(active ? wanted : item.quantity, limit),
          );
          await tx.cartItem.update({
            where: { id: item.id },
            data: { quantity, savedForLater: !active },
          });
          report.lines.push({
            variantId: line.variantId,
            outcome: wanted > limit ? 'LIMITED' : 'COMBINED',
            quantity,
          });
          continue;
        }

        if (lineCount >= MAX_CART_LINES) {
          report.lines.push({
            variantId: line.variantId,
            outcome: 'LIMITED',
            quantity: 0,
          });
          continue;
        }
        const quantity = Math.min(line.quantity, limit);
        await tx.cartItem.create({
          data: {
            cartId,
            variantId: line.variantId,
            quantity,
            savedForLater: line.savedForLater,
            addedPriceMinor: line.addedPriceMinor ?? variant.priceMinor,
          },
        });
        lineCount++;
        report.lines.push({
          variantId: line.variantId,
          outcome: line.quantity > limit ? 'LIMITED' : 'ADDED',
          quantity,
        });
      }
    });

    return { cart: await this.get(userId), merge: report };
  }

  // ── internals ─────────────────────────────────────────────────────

  private async lines(userId: string): Promise<Line[]> {
    const cart = await this.prisma.cart.findUnique({
      where: { userId },
      select: {
        items: {
          select: {
            variantId: true,
            quantity: true,
            savedForLater: true,
            addedPriceMinor: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return cart?.items ?? [];
  }

  private async cartId(userId: string): Promise<string> {
    const cart = await this.prisma.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
      select: { id: true },
    });
    return cart.id;
  }

  private async purchasable(variantId: string, userId: string) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      select: {
        stock: true,
        priceMinor: true,
        product: { select: SELLABLE_SELECT },
      },
    });
    if (!variant || !sellable(variant.product) || variant.stock <= 0) {
      throw new ConflictException({ code: 'VARIANT_UNAVAILABLE' });
    }
    // A seller cannot buy from their own shop (fake orders, reviews, commission games).
    if (variant.product.shop.ownerId === userId) {
      throw new ConflictException({ code: 'OWN_PRODUCT' });
    }
    return variant;
  }

  /** Builds the bag the customer sees from stored or guest lines. Exported for tests via the class. */
  async view(lines: Line[]): Promise<CartView> {
    const variants = lines.length
      ? await this.prisma.productVariant.findMany({
          where: { id: { in: lines.map((l) => l.variantId) } },
          select: VARIANT_SELECT,
        })
      : [];
    const byId = new Map(variants.map((v) => [v.id, v]));

    const views: CartLineView[] = lines.map((line) => {
      const v = byId.get(line.variantId);
      if (!v) {
        return emptyLine(line, 'UNAVAILABLE');
      }
      const product = {
        slug: v.product.slug,
        name: asLocalized(v.product.name),
        brand: v.product.brand,
        shop: shopRef(v.product.shop),
        image: firstImage(v.product.images),
      };
      const unitPrice = money(v.priceMinor, v.currency);
      const maxQuantity = Math.max(0, Math.min(v.stock, MAX_LINE_QUANTITY));

      let issue: CartLineIssue | null = null;
      if (!sellable(v.product)) issue = 'UNAVAILABLE';
      else if (v.stock <= 0) issue = 'OUT_OF_STOCK';
      else if (line.quantity > v.stock) issue = 'QUANTITY_REDUCED';

      const buyable =
        issue === null || issue === 'QUANTITY_REDUCED'
          ? Math.min(line.quantity, maxQuantity)
          : 0;

      return {
        variantId: line.variantId,
        product,
        options: asOptions(v.options),
        unitPrice,
        quantity: line.quantity,
        lineTotal: money(v.priceMinor * buyable, v.currency),
        savedForLater: line.savedForLater,
        maxQuantity,
        fewLeft: v.stock > 0 && v.stock <= LOW_STOCK ? v.stock : null,
        issue,
        previousPrice:
          line.addedPriceMinor != null && line.addedPriceMinor !== v.priceMinor
            ? money(line.addedPriceMinor, v.currency)
            : null,
      };
    });

    const counted = views.filter(
      (l) =>
        !l.savedForLater &&
        (l.issue === null || l.issue === 'QUANTITY_REDUCED'),
    );
    const subtotalMinor = counted.reduce(
      (sum, l) => sum + (l.lineTotal?.amountMinor ?? 0),
      0,
    );
    return {
      lines: views,
      groups: groupByShop(views),
      itemCount: counted.reduce(
        (sum, l) => sum + Math.min(l.quantity, l.maxQuantity),
        0,
      ),
      subtotal: money(subtotalMinor, DEFAULT_CURRENCY),
      vatIncluded: money(
        Math.round((subtotalMinor * VAT_NUMERATOR) / VAT_DENOMINATOR),
        DEFAULT_CURRENCY,
      ),
    };
  }
}

/**
 * Active lines grouped by shop, in the order each shop first appears. Saved-for-later lines
 * are left out (they are listed on their own). Totals use the same rule as the bag subtotal.
 */
export function groupByShop(lines: CartLineView[]): CartShopGroup[] {
  const groups = new Map<string, CartShopGroup>();
  for (const line of lines) {
    if (line.savedForLater) continue;
    const shop = line.product?.shop ?? null;
    const key = shop?.id ?? '';
    let group = groups.get(key);
    if (!group) {
      group = {
        shop,
        variantIds: [],
        itemCount: 0,
        subtotal: money(0, line.lineTotal?.currency ?? DEFAULT_CURRENCY),
      };
      groups.set(key, group);
    }
    group.variantIds.push(line.variantId);
    if (line.issue === null || line.issue === 'QUANTITY_REDUCED') {
      group.itemCount += Math.min(line.quantity, line.maxQuantity);
      group.subtotal = money(
        group.subtotal.amountMinor + (line.lineTotal?.amountMinor ?? 0),
        group.subtotal.currency,
      );
    }
  }
  return [...groups.values()];
}

/** Same variant twice in a guest bag → one line (quantities add, capped at the line limit). */
export function dedupe(lines: CartLineInput[]): Line[] {
  const map = new Map<string, Line>();
  for (const l of lines) {
    const savedForLater = l.savedForLater ?? false;
    const prev = map.get(l.variantId);
    if (!prev) {
      map.set(l.variantId, { ...l, savedForLater });
      continue;
    }
    prev.quantity = Math.min(prev.quantity + l.quantity, MAX_LINE_QUANTITY);
    prev.savedForLater = prev.savedForLater && savedForLater;
  }
  return [...map.values()];
}

function emptyLine(line: Line, issue: CartLineIssue): CartLineView {
  return {
    variantId: line.variantId,
    product: null,
    options: {},
    unitPrice: null,
    quantity: line.quantity,
    lineTotal: null,
    savedForLater: line.savedForLater,
    maxQuantity: 0,
    fewLeft: null,
    issue,
    previousPrice: null,
  };
}

function firstImage(value: unknown): ProductImage | null {
  if (!Array.isArray(value) || !value.length) return null;
  const first = value[0] as { url?: unknown; alt?: unknown };
  return typeof first?.url === 'string'
    ? { url: first.url, alt: asLocalized(first.alt) }
    : null;
}
