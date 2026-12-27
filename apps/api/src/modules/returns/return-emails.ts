import type { ReturnReason, ReturnStatus } from '@eco/shared';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { emailLang } from '../orders/order-email-templates.js';
import { EmailService } from '../notifications/email.service.js';
import {
  returnDecision,
  returnDisputed,
  returnRequested,
} from './return-email-templates.js';

/** Return emails. Like order emails, nothing here ever throws: mail must not undo a refund. */
@Injectable()
export class ReturnEmails {
  private readonly log = new Logger(ReturnEmails.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** To the shop owner: a new request, or a rejection the customer escalated. */
  async toShop(returnId: string, kind: 'REQUESTED' | 'DISPUTED') {
    await this.run(async () => {
      const r = await this.load(returnId);
      const owner = r?.shop.owner;
      if (!r || !owner?.email) return;
      const lang = emailLang(owner.locale);
      const base = {
        lang,
        returnNumber: r.number,
        link: this.link(lang, `/account/shop/returns/${r.id}`),
      };
      const { subject, text } =
        kind === 'REQUESTED'
          ? returnRequested({
              ...base,
              shopName: r.shop.name,
              orderNumber: r.shopOrder.order.number,
              reason: r.reason as ReturnReason,
              note: r.note,
            })
          : returnDisputed(base);
      await this.email.send({ to: owner.email, subject, text });
    });
  }

  /** To the customer: approved, rejected, refunded or closed. */
  async toCustomer(
    returnId: string,
    status: Extract<
      ReturnStatus,
      'APPROVED' | 'REJECTED' | 'REFUNDED' | 'CLOSED'
    >,
  ) {
    await this.run(async () => {
      const r = await this.load(returnId);
      if (!r?.user.email) return;
      const lang = emailLang(r.user.locale);
      const { subject, text } = returnDecision({
        lang,
        status,
        returnNumber: r.number,
        customerName: r.user.fullName,
        shopName: r.shop.name,
        sellerNote: r.sellerNote,
        staffNote: r.staffNote,
        refundMinor: r.refundMinor,
        currency: r.shopOrder.order.currency,
        refundedToCard: r.providerRefundId !== null,
        link: this.link(lang, `/account/returns/${r.id}`),
      });
      await this.email.send({ to: r.user.email, subject, text });
    });
  }

  private load(id: string) {
    return this.prisma.returnRequest.findUnique({
      where: { id },
      include: {
        user: { select: { email: true, fullName: true, locale: true } },
        shop: {
          select: {
            name: true,
            owner: { select: { email: true, locale: true } },
          },
        },
        shopOrder: {
          select: { order: { select: { number: true, currency: true } } },
        },
      },
    });
  }

  private link(lang: string, path: string): string {
    return `${this.config.get('WEB_ORIGIN', { infer: true })}/${lang}${path}`;
  }

  private async run(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (error) {
      this.log.error(
        'Could not send return email',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
}
