import type { AdminProductRow, AdminShopRow } from '@eco/shared';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { asLocalized } from './catalog.service.js';

const LIMIT = 100;

/**
 * Staff moderation (decision M4): products go live straight away, so staff can hide a product
 * or suspend a whole shop afterwards. Both need a reason the seller can read, and both can be undone.
 * Hiding is separate from the seller's own `status`, so a seller cannot re-publish a hidden product.
 */
@Injectable()
export class AdminModerationService {
  constructor(private readonly prisma: PrismaService) {}

  async products(filter: {
    q?: string;
    hidden?: boolean;
  }): Promise<AdminProductRow[]> {
    const q = filter.q?.trim();
    const where: Prisma.ProductWhereInput = {
      ...(filter.hidden ? { hiddenAt: { not: null } } : {}),
      ...(q
        ? {
            OR: [
              { slug: { contains: q, mode: 'insensitive' } },
              { brand: { contains: q, mode: 'insensitive' } },
              { shop: { name: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.product.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
      include: { shop: { select: { id: true, name: true, status: true } } },
    });
    return rows.map((p) => {
      const images = Array.isArray(p.images) ? p.images : [];
      const cover = images[0] as { url?: unknown } | undefined;
      return {
        id: p.id,
        slug: p.slug,
        name: asLocalized(p.name),
        status: p.status,
        priceFromMinor: p.priceFromMinor,
        cover: typeof cover?.url === 'string' ? cover.url : null,
        shop: p.shop,
        hiddenAt: p.hiddenAt?.toISOString() ?? null,
        hiddenReason: p.hiddenReason,
      };
    });
  }

  async hideProduct(id: string, reason: string): Promise<void> {
    const { count } = await this.prisma.product.updateMany({
      where: { id },
      data: { hiddenAt: new Date(), hiddenReason: reason },
    });
    if (count === 0) throw new NotFoundException();
  }

  async restoreProduct(id: string): Promise<void> {
    const { count } = await this.prisma.product.updateMany({
      where: { id },
      data: { hiddenAt: null, hiddenReason: null },
    });
    if (count === 0) throw new NotFoundException();
  }

  async shops(status?: AdminShopRow['status']): Promise<AdminShopRow[]> {
    const rows = await this.prisma.shop.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
      include: {
        owner: { select: { email: true, fullName: true } },
        _count: { select: { products: true } },
      },
    });
    return rows.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      status: s.status,
      suspendedReason: s.suspendedReason,
      owner: s.owner,
      productCount: s._count.products,
      createdAt: s.createdAt.toISOString(),
    }));
  }

  /** ACTIVE → SUSPENDED. Customers stop seeing the shop and its products; bag lines become unavailable. */
  async suspendShop(id: string, reason: string): Promise<void> {
    const { count } = await this.prisma.shop.updateMany({
      where: { id, status: 'ACTIVE' },
      data: { status: 'SUSPENDED', suspendedReason: reason },
    });
    if (count === 0) await this.explain(id);
  }

  /** SUSPENDED → ACTIVE. Products the seller or staff hid stay hidden. */
  async reactivateShop(id: string): Promise<void> {
    const { count } = await this.prisma.shop.updateMany({
      where: { id, status: 'SUSPENDED' },
      data: { status: 'ACTIVE', suspendedReason: null },
    });
    if (count === 0) await this.explain(id);
  }

  /** Nothing changed: either there is no such shop or it is in the wrong state. */
  private async explain(id: string): Promise<never> {
    const shop = await this.prisma.shop.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!shop) throw new NotFoundException();
    throw new ConflictException({ code: 'INVALID_STATE', status: shop.status });
  }
}
