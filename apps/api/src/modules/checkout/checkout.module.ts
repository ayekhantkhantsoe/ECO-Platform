import { Module } from '@nestjs/common';

import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';

/**
 * Ordinary cart checkout: address → delivery → payment (S5). Server calculates totals; idempotent checkout attempts. Quote and campaign checkouts stay separate flows.
 */
@Module({
  controllers: [CheckoutController],
  providers: [CheckoutService],
})
export class CheckoutModule {}
