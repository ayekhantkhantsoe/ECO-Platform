import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../config/env.js';

export type EmailMessage = { to: string; subject: string; text: string };

/**
 * Sends plain-text email. With RESEND_API_KEY set it uses Resend's HTTP API; without it
 * nothing leaves the machine: outside production the message is printed to the API log so
 * you can see what would have been sent, in production only a one-line notice is logged
 * (never customer details). Swap the provider here and nothing else changes.
 */
@Injectable()
export class EmailService {
  private readonly log = new Logger(EmailService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Throws when the provider refuses; callers decide whether that matters. */
  async send(message: EmailMessage): Promise<void> {
    const key = this.config.get('RESEND_API_KEY', { infer: true });
    if (!key) {
      if (this.config.get('NODE_ENV', { infer: true }) === 'production') {
        this.log.warn('Email not sent: RESEND_API_KEY is not set');
      } else {
        this.log.log(
          `Email (not sent, no RESEND_API_KEY) to ${message.to}\nSubject: ${message.subject}\n\n${message.text}`,
        );
      }
      return;
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.config.get('EMAIL_FROM', { infer: true }),
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
    });
    if (!response.ok) {
      throw new Error(`Email provider answered ${response.status}`);
    }
  }
}
