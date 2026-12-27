import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../config/env.js';
import { PayoutsService } from './payouts.service.js';

const EVERY_MS = 3_600_000;

/** Once an hour, pays shops whose orders are past the return window. Off in tests. */
@Injectable()
export class PayoutsJob implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(PayoutsJob.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly payouts: PayoutsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit() {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    if (!this.config.get('STRIPE_SECRET_KEY', { infer: true })) return;
    // Also shortly after start, so a restarted server does not wait an hour.
    setTimeout(() => void this.run(), 30_000).unref();
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run(): Promise<void> {
    try {
      const count = await this.payouts.payDue();
      if (count > 0) this.log.log(`Sent ${count} payout(s)`);
    } catch (error) {
      this.log.error(
        'Sending payouts failed',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
}
