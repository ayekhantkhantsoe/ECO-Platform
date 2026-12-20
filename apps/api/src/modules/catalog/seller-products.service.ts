import {
  type ProductInput,
  type SellerProductDetail,
  type SellerProductRow,
  type VariantInput,
} from '@eco/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { slugify } from '../../common/slug.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { asLocalized, asOptions } from './catalog.service.js';

const UNIQUE_VIOLATION = 'P2002';

/**
 * A seller manages the products of their own shop. The shop must be ACTIVE (approved).
 * Products go live as soon as the seller sets them ACTIVE: no review step (decision M4).
 * Photos are managed separately (ProductImagesService).
 */
@Injectable()
export class SellerProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser): Promise<SellerProductRow[]> {
    const shop = await this.shopOf(user);
    const products = await this.prisma.product.findMany({
      where: { shopId: shop.id },
      orderBy: { createdAt: 'desc' },
      include: { variants: { select: { stock: true } } },
    });
    return products.map((p) => {
      const images = Array.isArray(p.images) ? p.images : [];
      const cover = images[0] as { url?: unknown } | undefined;
      return {
        id: p.id,
        slug: p.slug,
        name: asLocalized(p.name),
        status: p.status,
        priceFromMinor: p.priceFromMinor,
        variantCount: p.variants.length,
        stockTotal: p.variants.reduce((sum, v) => sum + v.stock, 0),
        imageCount: images.length,
        cover: typeof cover?.url === 'string' ? cover.url : null,
        hiddenReason: p.hiddenAt ? (p.hiddenReason ?? '') : null,
      };
    });
  }

  async get(user: AuthUser, id: string): Promise<SellerProductDetail> {
    const shop = await this.shopOf(user);
    return this.detail(await this.owned(shop.id, id));
  }

  async create(
    user: AuthUser,
    input: ProductInput,
  ): Promise<SellerProductDetail> {
    const shop = await this.shopOf(user);
    await this.assertCategory(input.categoryId);

    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            slug: await this.freeSlug(tx, input.name.en),
            shopId: shop.id,
            ...this.fields(input),
          },
        });
        await tx.productVariant.createMany({
          data: input.variants.map((v) => this.variantData(product.id, v)),
        });
        await this.syncPrice(tx, product.id);
        return product.id;
      });
      return this.detail(await this.owned(shop.id, id));
    } catch (error) {
      throw this.translate(error);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    input: ProductInput,
  ): Promise<SellerProductDetail> {
    const shop = await this.shopOf(user);
    await this.owned(shop.id, id);
    await this.assertCategory(input.categoryId);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Product" WHERE id = ${id}::uuid FOR UPDATE`;
        await tx.product.update({
          where: { id },
          data: this.fields(input),
        });

        const existing = await tx.productVariant.findMany({
          where: { productId: id },
          select: { id: true },
        });
        const known = new Set(existing.map((v) => v.id));
        const kept = new Set<string>();

        for (const v of input.variants) {
          if (v.id) {
            // An id that isn't this product's is a mistake or an attempt to touch another's.
            if (!known.has(v.id)) throw new BadRequestException();
            kept.add(v.id);
            await tx.productVariant.update({
              where: { id: v.id },
              data: this.variantFields(v),
            });
          } else {
            await tx.productVariant.create({ data: this.variantData(id, v) });
          }
        }

        // Variants left out of the form are removed, with any bag lines holding them.
        // (When orders exist, variants that were ever bought must be kept instead.)
        const removed = [...known].filter((vid) => !kept.has(vid));
        if (removed.length) {
          await tx.cartItem.deleteMany({
            where: { variantId: { in: removed } },
          });
          await tx.productVariant.deleteMany({
            where: { id: { in: removed } },
          });
        }
        await this.syncPrice(tx, id);
      });
      return this.detail(await this.owned(shop.id, id));
    } catch (error) {
      throw this.translate(error);
    }
  }

  // ---- helpers ----

  private async shopOf(user: AuthUser) {
    const shop = await this.prisma.shop.findUnique({
      where: { ownerId: user.id },
      select: { id: true, slug: true, status: true, suspendedReason: true },
    });
    if (!shop) throw new ForbiddenException({ code: 'NO_SHOP' });
    if (shop.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'SHOP_NOT_ACTIVE',
        status: shop.status,
        reason: shop.suspendedReason,
      });
    }
    return shop;
  }

  private async owned(shopId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, shopId },
      include: { variants: { orderBy: { createdAt: 'asc' } } },
    });
    if (!product) throw new NotFoundException();
    return product;
  }

  private async assertCategory(id: string) {
    const found = await this.prisma.category.count({ where: { id } });
    if (!found) throw new BadRequestException({ code: 'INVALID_CATEGORY' });
  }

  private fields(input: ProductInput) {
    return {
      name: clean(input.name),
      description: clean(input.description),
      categoryId: input.categoryId,
      brand: input.brand || null,
      status: input.status,
    } satisfies Prisma.ProductUncheckedUpdateInput;
  }

  private variantFields(v: VariantInput) {
    return {
      ...(v.sku ? { sku: v.sku } : {}),
      options: v.options,
      priceMinor: v.priceMinor,
      compareAtMinor: v.compareAtMinor ?? null,
      stock: v.stock,
    };
  }

  private variantData(productId: string, v: VariantInput) {
    return {
      ...this.variantFields(v),
      productId,
      sku: v.sku ?? `ECO-${randomBytes(4).toString('hex').toUpperCase()}`,
    };
  }

  private async syncPrice(tx: Prisma.TransactionClient, productId: string) {
    const { _min } = await tx.productVariant.aggregate({
      where: { productId },
      _min: { priceMinor: true },
    });
    await tx.product.update({
      where: { id: productId },
      data: { priceFromMinor: _min.priceMinor ?? 0 },
    });
  }

  private async freeSlug(
    tx: Prisma.TransactionClient,
    name: string,
  ): Promise<string> {
    const base = slugify(name) || 'product';
    let slug = base;
    for (let attempt = 0; attempt < 5; attempt++) {
      const taken = await tx.product.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (!taken) return slug;
      slug = `${base}-${randomBytes(2).toString('hex')}`;
    }
    return `${base}-${randomBytes(6).toString('hex')}`;
  }

  private translate(error: unknown): unknown {
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
      return new ConflictException({ code: 'SKU_TAKEN' });
    }
    return error;
  }

  private detail(
    p: Prisma.ProductGetPayload<{ include: { variants: true } }>,
  ): SellerProductDetail {
    return {
      id: p.id,
      slug: p.slug,
      name: asLocalized(p.name),
      description: asLocalized(p.description),
      categoryId: p.categoryId,
      brand: p.brand,
      status: p.status,
      hiddenReason: p.hiddenAt ? (p.hiddenReason ?? '') : null,
      variants: p.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        options: asOptions(v.options),
        priceMinor: v.priceMinor,
        compareAtMinor: v.compareAtMinor,
        stock: v.stock,
      })),
    };
  }
}

/** Drops empty strings so a locale the seller left blank falls back to English. */
function clean(text: Record<string, string | undefined>) {
  return Object.fromEntries(Object.entries(text).filter(([, v]) => v));
}
