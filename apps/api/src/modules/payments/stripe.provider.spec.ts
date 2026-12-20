import { ConfigService } from '@nestjs/config';
import { money } from '@eco/shared';

import { StripePaymentProvider } from './stripe.provider.js';

describe('StripePaymentProvider', () => {
  const provider = new StripePaymentProvider(
    new ConfigService({ STRIPE_SECRET_KEY: '' }) as never,
  );

  it('rejects charges below the AED minimum', async () => {
    await expect(
      provider.createPayment({
        amount: money(150),
        idempotencyKey: 'k',
        reference: 'r',
      }),
    ).rejects.toThrow(RangeError);
  });
});

describe('StripePaymentProvider webhook', () => {
  it('refuses a webhook without a configured secret', () => {
    const provider = new StripePaymentProvider(
      new ConfigService({ STRIPE_SECRET_KEY: 'sk_test_x' }) as never,
    );
    expect(() => provider.parseWebhook(Buffer.from('{}'), 'sig')).toThrow();
  });

  it('rejects a webhook with a wrong signature', () => {
    const provider = new StripePaymentProvider(
      new ConfigService({
        STRIPE_SECRET_KEY: 'sk_test_x',
        STRIPE_WEBHOOK_SECRET: 'whsec_test',
      }) as never,
    );
    expect(() =>
      provider.parseWebhook(Buffer.from('{"id":"evt_1"}'), 't=1,v1=bad'),
    ).toThrow();
  });
});
