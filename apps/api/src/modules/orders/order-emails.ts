import type { AddressLike, FulfillmentStatus } from '@eco/shared';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EmailService } from '../notifications/email.service.js';
import {
  customerReceipt,
  emailLang,
  sellerNewOrder,
  shopCancelled,
  shipmentUpdate,
} from './order-email-templates.js';

const ITEM = {
  name: true,
  options: true,
  quantity: true,
  lineTotalMinor: true,
} as const;

/**
 * Order emails. Email is a courtesy: nothing here ever throws, so a mail problem can never
 * undo a payment or block a shop. Failures are logged without addresses or order contents.
 */
@Injectable()
export class OrderEmails {
  private readonly log = new Logger(OrderEmails.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Receipt to the customer and a "pack this" notice to each shop owner. */
  async orderPaid(orderId: string): Promise<void> {
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: {
          user: { select: { email: true, fullName: true, locale: true } },
          shopOrders: {
            orderBy: { createdAt: 'asc' },
            include: {
              shop: {
                select: {
                  name: true,
                  owner: { select: { email: true, locale: true } },
                },
              },
              items: { select: ITEM },
            },
          },
        },
      });
      if (!order) return;
      const address = order.address as AddressLike;

      const sends: Promise<void>[] = [];
      if (order.user.email) {
        const lang = emailLang(order.user.locale);
        const { subject, text } = customerReceipt({
          lang,
          currency: order.currency,
          customerName: order.user.fullName,
          orderNumber: order.number,
          shops: order.shopOrders.map((s) => ({
            name: s.shop.name,
            items: s.items,
            subtotalMinor: s.subtotalMinor,
            deliveryMinor: s.deliveryMinor,
          })),
          subtotalMinor: order.subtotalMinor,
          deliveryMinor: order.deliveryMinor,
          totalMinor: order.totalMinor,
          vatMinor: order.vatMinor,
          address,
          link: this.link(lang, `/account/orders/${order.id}`),
        });
        sends.push(this.email.send({ to: order.user.email, subject, text }));
      }
      for (const s of order.shopOrders) {
        const owner = s.shop.owner;
        if (!owner?.email) continue;
        const lang = emailLang(owner.locale);
        const { subject, text } = sellerNewOrder({
          lang,
          currency: order.currency,
          shopName: s.shop.name,
          orderNumber: order.number,
          items: s.items,
          subtotalMinor: s.subtotalMinor,
          deliveryMinor: s.deliveryMinor,
          totalMinor: s.totalMinor,
          address,
          link: this.link(lang, '/account/shop/orders'),
        });
        sends.push(this.email.send({ to: owner.email, subject, text }));
      }
      this.logFailures(await Promise.allSettled(sends));
    } catch (error) {
      this.log.error('Could not prepare order emails', errorText(error));
    }
  }

  /** Tells the customer when a shop ships or delivers its part. */
  async shopOrderMoved(
    shopOrderId: string,
    status: FulfillmentStatus,
  ): Promise<void> {
    if (status !== 'SHIPPED' && status !== 'DELIVERED') return;
    try {
      const shopOrder = await this.prisma.shopOrder.findUnique({
        where: { id: shopOrderId },
        include: {
          shop: { select: { name: true } },
          order: {
            select: {
              id: true,
              number: true,
              user: { select: { email: true, fullName: true, locale: true } },
            },
          },
        },
      });
      const user = shopOrder?.order.user;
      if (!shopOrder || !user?.email) return;
      const lang = emailLang(user.locale);
      const { subject, text } = shipmentUpdate({
        lang,
        customerName: user.fullName,
        orderNumber: shopOrder.order.number,
        shopName: shopOrder.shop.name,
        status,
        link: this.link(lang, `/account/orders/${shopOrder.order.id}`),
      });
      await this.email.send({ to: user.email, subject, text });
    } catch (error) {
      this.log.error('Could not send shipment email', errorText(error));
    }
  }

  /** Tells the customer a shop cancelled its part and the money is on its way back. */
  async shopOrderCancelled(shopOrderId: string): Promise<void> {
    try {
      const s = await this.prisma.shopOrder.findUnique({
        where: { id: shopOrderId },
        include: {
          shop: { select: { name: true } },
          order: {
            select: {
              id: true,
              number: true,
              currency: true,
              user: { select: { email: true, fullName: true, locale: true } },
            },
          },
        },
      });
      const user = s?.order.user;
      if (!s || !user?.email) return;
      const lang = emailLang(user.locale);
      const { subject, text } = shopCancelled({
        lang,
        currency: s.order.currency,
        customerName: user.fullName,
        orderNumber: s.order.number,
        shopName: s.shop.name,
        reason: s.cancelReason ?? '',
        refundMinor: s.totalMinor,
        refundedToCard: s.cancelRefundId !== null,
        link: this.link(lang, `/account/orders/${s.order.id}`),
      });
      await this.email.send({ to: user.email, subject, text });
    } catch (error) {
      this.log.error('Could not send cancellation email', errorText(error));
    }
  }

  private link(lang: string, path: string): string {
    return `${this.config.get('WEB_ORIGIN', { infer: true })}/${lang}${path}`;
  }

  private logFailures(results: PromiseSettledResult<void>[]) {
    for (const r of results) {
      if (r.status === 'rejected') {
        this.log.error('Order email was not sent', errorText(r.reason));
      }
    }
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
