import { Module } from '@nestjs/common';

import { PaymentsModule } from '../payments/payments.module.js';
import { PayoutsController } from './payouts.controller.js';
import { PayoutsJob } from './payouts.job.js';
import { PayoutsService } from './payouts.service.js';

/** Stripe Connect onboarding and delayed transfers to shops. */
@Module({
  imports: [PaymentsModule],
  controllers: [PayoutsController],
  providers: [PayoutsService, PayoutsJob],
})
export class PayoutsModule {}
