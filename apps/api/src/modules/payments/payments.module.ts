import { Module } from '@nestjs/common';

import { PAYMENT_PROVIDER } from './payment-provider.js';
import { StripePaymentProvider } from './stripe.provider.js';

/** Hosted payment pages, refunds — behind the PaymentProvider port. */
@Module({
  providers: [{ provide: PAYMENT_PROVIDER, useClass: StripePaymentProvider }],
  exports: [PAYMENT_PROVIDER],
})
export class PaymentsModule {}
