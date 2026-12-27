import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EmailService } from '../notifications/email.service.js';
import { emailLang } from '../orders/order-email-templates.js';

/** Arabic is a first draft. The message itself is not copied into the mail. */
const WORDS = {
  en: {
    shop: (n: string) => `New message on request ${n}`,
    MESSAGE: (n: string) => `The shop replied to your request ${n}`,
    QUOTE: (n: string) => `You have a new quote on request ${n}`,
    open: 'Open the request',
  },
  ar: {
    shop: (n: string) => `رسالة جديدة على الطلب ${n}`,
    MESSAGE: (n: string) => `ردّ المتجر على طلبك ${n}`,
    QUOTE: (n: string) => `لديك عرض سعر جديد على الطلب ${n}`,
    open: 'افتح الطلب',
  },
} as const;

/** Like the other emails, nothing here ever throws. */
@Injectable()
export class ConversationEmails {
  private readonly log = new Logger(ConversationEmails.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async toShop(threadId: string) {
    await this.run(async () => {
      const t = await this.load(threadId);
      const owner = t?.shop.owner;
      if (!t || !owner?.email) return;
      await this.send(
        owner.email,
        owner.locale,
        'shop',
        t.number,
        `/account/shop/inbox/${t.id}`,
      );
    });
  }

  async toCustomer(threadId: string, kind: 'MESSAGE' | 'QUOTE') {
    await this.run(async () => {
      const t = await this.load(threadId);
      if (!t?.user.email) return;
      await this.send(
        t.user.email,
        t.user.locale,
        kind,
        t.number,
        `/account/conversations/${t.id}`,
      );
    });
  }

  private async send(
    to: string,
    locale: Parameters<typeof emailLang>[0],
    kind: 'shop' | 'MESSAGE' | 'QUOTE',
    number: string,
    path: string,
  ) {
    const lang = emailLang(locale);
    const subject = WORDS[lang][kind](number);
    const origin = this.config
      .get('WEB_ORIGIN', { infer: true })
      .split(',')[0]!
      .trim();
    const text = `${subject}\n\n${WORDS[lang].open}: ${origin}/${lang}${path}`;
    await this.email.send({ to, subject, text });
  }

  private load(id: string) {
    return this.prisma.requestThread.findUnique({
      where: { id },
      select: {
        id: true,
        number: true,
        user: { select: { email: true, locale: true } },
        shop: {
          select: { owner: { select: { email: true, locale: true } } },
        },
      },
    });
  }

  private async run(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (error) {
      this.log.error(
        'Could not send request email',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
}
