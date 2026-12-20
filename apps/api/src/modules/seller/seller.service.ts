import {
  type SellerApplicationInput,
  type SellerApplicationReview,
  type SellerApplicationStatus,
  type SellerApplicationView,
  type SellerSample,
} from '@eco/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';

import type { AuthUser } from '../../common/auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { asLocalized } from '../catalog/catalog.service.js';

const WITH_SHOP = {
  shop: {
    select: { id: true, slug: true, name: true, businessType: true },
  },
} satisfies Prisma.SellerApplicationInclude;

const WITH_REVIEW = {
  ...WITH_SHOP,
  user: { select: { id: true, email: true, fullName: true } },
} satisfies Prisma.SellerApplicationInclude;

/** Prisma's error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = 'P2002';

type ApplicationRow = Prisma.SellerApplicationGetPayload<{
  include: typeof WITH_SHOP;
}>;

/**
 * Selling on ECO starts as an application (marketplace decision D01a, open question 4):
 * applying creates the applicant's Shop as PENDING (hidden from customers); staff approve
 * it (shop ACTIVE, user becomes SELLER) or reject it with a reason. A rejected applicant
 * may resubmit; the same application row and shop are reused.
 */
@Injectable()
export class SellerService {
  constructor(private readonly prisma: PrismaService) {}

  async mine(user: AuthUser): Promise<SellerApplicationView | null> {
    const row = await this.prisma.sellerApplication.findUnique({
      where: { userId: user.id },
      include: WITH_SHOP,
    });
    return row ? toView(row) : null;
  }

  async apply(
    user: AuthUser,
    input: SellerApplicationInput,
  ): Promise<SellerApplicationView> {
    await this.assertCategoriesExist(input.categoryIds);
    const categoryIds = [...new Set(input.categoryIds)];
    const fields = {
      phone: input.phone,
      licenseNumber: input.licenseNumber ?? null,
      categoryIds,
      samples: input.samples as Prisma.InputJsonValue,
      termsAcceptedAt: new Date(),
    };

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.sellerApplication.findUnique({
          where: { userId: user.id },
        });

        if (existing) {
          // Only a rejected application can be sent again.
          if (existing.status !== 'REJECTED') {
            throw new ConflictException({ code: 'APPLICATION_EXISTS' });
          }
          await tx.shop.update({
            where: { id: existing.shopId },
            data: {
              name: input.shopName,
              businessType: input.businessType,
              status: 'PENDING',
            },
          });
          return tx.sellerApplication.update({
            where: { id: existing.id },
            data: {
              ...fields,
              status: 'PENDING',
              rejectionReason: null,
              reviewedById: null,
              reviewedAt: null,
            },
            include: WITH_SHOP,
          });
        }

        const shop = await tx.shop.create({
          data: {
            name: input.shopName,
            businessType: input.businessType,
            slug: await this.freeSlug(tx, input.shopName),
            status: 'PENDING',
            ownerId: user.id,
          },
        });
        return tx.sellerApplication.create({
          data: { ...fields, userId: user.id, shopId: shop.id },
          include: WITH_SHOP,
        });
      });
      return toView(row);
    } catch (error) {
      // The user already owns a shop that was set up by hand (no application row).
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ConflictException({ code: 'APPLICATION_EXISTS' });
      }
      throw error;
    }
  }

  // ---- staff ----

  async list(
    status: SellerApplicationStatus = 'PENDING',
  ): Promise<SellerApplicationReview[]> {
    const rows = await this.prisma.sellerApplication.findMany({
      where: { status },
      orderBy: { createdAt: 'asc' },
      include: WITH_REVIEW,
    });
    const ids = [...new Set(rows.flatMap((r) => r.categoryIds))];
    const categories = ids.length
      ? await this.prisma.category.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true },
        })
      : [];
    const byId = new Map(categories.map((c) => [c.id, c]));

    return rows.map((row) => ({
      ...toView(row),
      applicant: row.user,
      categories: row.categoryIds.flatMap((id) => {
        const category = byId.get(id);
        return category
          ? [{ id, name: asLocalized(category.name) as Record<string, string> }]
          : [];
      }),
    }));
  }

  async approve(staff: AuthUser, id: string): Promise<SellerApplicationView> {
    return this.decide(id, async (tx, application) => {
      await tx.shop.update({
        where: { id: application.shopId },
        data: {
          status: 'ACTIVE',
          allowedCategoryIds: application.categoryIds,
        },
      });
      // Staff keep their own role; only customers become sellers.
      await tx.user.updateMany({
        where: { id: application.userId, role: 'CUSTOMER' },
        data: { role: 'SELLER' },
      });
      return tx.sellerApplication.update({
        where: { id },
        data: {
          status: 'APPROVED',
          rejectionReason: null,
          reviewedById: staff.id,
          reviewedAt: new Date(),
        },
        include: WITH_SHOP,
      });
    });
  }

  async reject(
    staff: AuthUser,
    id: string,
    reason: string,
  ): Promise<SellerApplicationView> {
    return this.decide(id, async (tx, application) => {
      await tx.shop.update({
        where: { id: application.shopId },
        data: { status: 'CLOSED' },
      });
      return tx.sellerApplication.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectionReason: reason,
          reviewedById: staff.id,
          reviewedAt: new Date(),
        },
        include: WITH_SHOP,
      });
    });
  }

  /** Runs a decision on a still-pending application, serialised on its row. */
  private async decide(
    id: string,
    work: (
      tx: Prisma.TransactionClient,
      application: { shopId: string; userId: string; categoryIds: string[] },
    ) => Promise<ApplicationRow>,
  ): Promise<SellerApplicationView> {
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "SellerApplication" WHERE id = ${id}::uuid FOR UPDATE`;
      const application = await tx.sellerApplication.findUnique({
        where: { id },
      });
      if (!application) throw new NotFoundException();
      if (application.status !== 'PENDING') {
        throw new ConflictException({ code: 'ALREADY_DECIDED' });
      }
      return work(tx, application);
    });
    return toView(row);
  }

  private async assertCategoriesExist(ids: string[]) {
    const unique = [...new Set(ids)];
    const found = await this.prisma.category.count({
      where: { id: { in: unique } },
    });
    if (found !== unique.length) {
      throw new BadRequestException({ code: 'INVALID_CATEGORY' });
    }
  }

  /** "Casa Lino" → "casa-lino", with a short random suffix if that is taken. */
  private async freeSlug(
    tx: Prisma.TransactionClient,
    name: string,
  ): Promise<string> {
    const base = slugify(name) || 'shop';
    let slug = base;
    for (let attempt = 0; attempt < 5; attempt++) {
      const taken = await tx.shop.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (!taken) return slug;
      slug = `${base}-${randomBytes(2).toString('hex')}`;
    }
    return `${base}-${randomBytes(6).toString('hex')}`;
  }
}

export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
}

function toView(row: ApplicationRow): SellerApplicationView {
  return {
    id: row.id,
    status: row.status,
    shop: { id: row.shop.id, slug: row.shop.slug, name: row.shop.name },
    businessType: row.shop.businessType,
    phone: row.phone,
    licenseNumber: row.licenseNumber,
    categoryIds: row.categoryIds,
    samples: row.samples as SellerSample[],
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt.toISOString(),
  };
}
