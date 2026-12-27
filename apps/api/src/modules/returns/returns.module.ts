import { Module } from '@nestjs/common';

import { PaymentsModule } from '../payments/payments.module.js';
import { ReturnEmails } from './return-emails.js';
import {
  AdminReturnsController,
  ReturnsController,
  SellerReturnsController,
} from './returns.controller.js';
import { ReturnsService } from './returns.service.js';

/**
 * Return requests and refunds with traceable status (M8). The shop decides, the refund goes
 * back through the payment provider, and staff settle disputes.
 */
@Module({
  imports: [PaymentsModule],
  controllers: [
    ReturnsController,
    SellerReturnsController,
    AdminReturnsController,
  ],
  providers: [ReturnsService, ReturnEmails],
})
export class ReturnsModule {}
