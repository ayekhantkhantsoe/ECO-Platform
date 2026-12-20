import {
  ADMIN_ORDERS_PAGE_SIZE,
  type AdminOrderList,
  type AdminOrderView,
  type PaymentStatus,
} from '@eco/shared';
import { Injectable, NotFoundException } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ORDER_INCLUDE, orderView } from './orders.service.js';

/** Staff read every order (no changes yet: refunds and cancellations come with M8). */
@Injectable()
export class AdminOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: {
    q?: string;
    payment?: PaymentStatus;
    page: number;
  }): Promise<AdminOrderList> {
    const q = filter.q?.trim();
    const where: Prisma.OrderWhereInput = {
      ...(filter.payment ? { paymentStatus: filter.payment } : {}),
      ...(q
        ? {
            OR: [
              { number: { contains: q, mode: 'insensitive' } },
              { user: { email: { contains: q, mode: 'insensitive' } } },
              { user: { fullName: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (filter.page - 1) * ADMIN_ORDERS_PAGE_SIZE,
        take: ADMIN_ORDERS_PAGE_SIZE,
        include: {
          user: { select: { email: true, fullName: true } },
          shopOrders: { select: { fulfillmentStatus: true } },
        },
      }),
    ]);

    return {
      items: rows.map((o) => ({
        id: o.id,
        number: o.number,
        createdAt: o.createdAt.toISOString(),
        currency: o.currency,
        paymentStatus: o.paymentStatus,
        totalMinor: o.totalMinor,
        customer: { email: o.user.email, fullName: o.user.fullName },
        shopCount: o.shopOrders.length,
        fulfillment: o.shopOrders.map((s) => s.fulfillmentStatus),
      })),
      total,
      page: filter.page,
      pageSize: ADMIN_ORDERS_PAGE_SIZE,
      hasMore: filter.page * ADMIN_ORDERS_PAGE_SIZE < total,
    };
  }

  async get(id: string): Promise<AdminOrderView> {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        ...ORDER_INCLUDE,
        user: {
          select: { id: true, email: true, fullName: true, phone: true },
        },
      },
    });
    if (!order) throw new NotFoundException();
    return { ...orderView(order), customer: order.user };
  }
}
