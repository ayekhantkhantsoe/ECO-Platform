import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../config/env.js';
import { OrdersService } from './orders.service.js';

const EVERY_MS = 60_000;

/**
 * Once a minute, cancels orders that waited too long for payment and puts their stock back
 * on sale. A plain timer, so it needs no extra service; running it on several instances is
 * safe (see OrdersService.expireUnpaid). Off when running tests.
 */
@Injectable()
export class OrdersExpiryJob implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(OrdersExpiryJob.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly orders: OrdersService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit() {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run(): Promise<void> {
    try {
      const count = await this.orders.expireUnpaid();
      if (count > 0) {
        this.log.log(`Cancelled ${count} unpaid order(s) and released stock`);
      }
    } catch (error) {
      this.log.error(
        'Sweeping unpaid orders failed',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
}
