import type { AdminCustomerRow, AdminRefundRow, AuditEntry } from '@eco/shared';
import { Injectable } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const LIMIT = 100;

/** Read-only staff views: the audit log, money sent back, and customers. */
@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async audit(): Promise<AuditEntry[]> {
    const rows = await this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
    });
    return rows.map((r) => ({
      id: r.id,
      actorEmail: r.actorEmail,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId,
      detail: r.detail,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async refunds(): Promise<AdminRefundRow[]> {
    const order = {
      select: { id: true, number: true, currency: true },
    } as const;
    const [returns, cancelled] = await Promise.all([
      this.prisma.returnRequest.findMany({
        where: { status: 'REFUNDED' },
        orderBy: { refundedAt: 'desc' },
        take: LIMIT,
        include: {
          shop: { select: { name: true } },
          shopOrder: { select: { order } },
        },
      }),
      this.prisma.shopOrder.findMany({
        where: { cancelledAt: { not: null } },
        orderBy: { cancelledAt: 'desc' },
        take: LIMIT,
        include: { shop: { select: { name: true } }, order },
      }),
    ]);
    const rows: AdminRefundRow[] = [
      ...returns.map((r) => ({
        kind: 'RETURN' as const,
        reference: r.number,
        orderId: r.shopOrder.order.id,
        orderNumber: r.shopOrder.order.number,
        shopName: r.shop.name,
        amountMinor: r.refundMinor,
        currency: r.shopOrder.order.currency,
        toCard: r.providerRefundId !== null,
        at: (r.refundedAt ?? r.updatedAt).toISOString(),
      })),
      ...cancelled.map((s) => ({
        kind: 'SHOP_CANCEL' as const,
        reference: s.order.number,
        orderId: s.order.id,
        orderNumber: s.order.number,
        shopName: s.shop.name,
        amountMinor: s.totalMinor,
        currency: s.order.currency,
        toCard: s.cancelRefundId !== null,
        at: s.cancelledAt!.toISOString(),
      })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, LIMIT);
  }

  async customers(q?: string): Promise<AdminCustomerRow[]> {
    const term = q?.trim();
    const where: Prisma.UserWhereInput = term
      ? {
          OR: [
            { email: { contains: term, mode: 'insensitive' } },
            { fullName: { contains: term, mode: 'insensitive' } },
            { phone: { contains: term } },
          ],
        }
      : {};
    const users = await this.prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    });
    const paid = await this.prisma.order.groupBy({
      by: ['userId'],
      where: {
        userId: { in: users.map((u) => u.id) },
        paymentStatus: 'SUCCEEDED',
      },
      _count: { _all: true },
      _sum: { totalMinor: true },
    });
    const byUser = new Map(paid.map((p) => [p.userId, p]));
    return users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      role: u.role,
      paidOrders: byUser.get(u.id)?._count._all ?? 0,
      paidTotalMinor: byUser.get(u.id)?._sum.totalMinor ?? 0,
      joinedAt: u.createdAt.toISOString(),
    }));
  }
}
