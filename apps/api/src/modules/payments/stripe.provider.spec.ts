import { ConfigService } from '@nestjs/config';
import { money } from '@eco/shared';

import { StripePaymentProvider } from './stripe.provider.js';
import { checkoutLines } from './stripe.provider.js';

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

describe('checkoutLines', () => {
  const base = {
    orderId: 'o1',
    orderNumber: 'ECO-1',
    amount: { amountMinor: 11500, currency: 'AED' as const },
    successUrl: 's',
    cancelUrl: 'c',
    idempotencyKey: 'k',
  };

  it('lists items when they add up to the total', () => {
    const rows = checkoutLines({
      ...base,
      lines: [
        { name: 'Shirt', unitAmountMinor: 5000, quantity: 2 },
        { name: 'Delivery', unitAmountMinor: 1500, quantity: 1 },
      ],
    });
    expect(rows.map((r) => r.price_data.product_data.name)).toEqual([
      'Shirt',
      'Delivery',
    ]);
  });

  it('falls back to one row when they do not', () => {
    const rows = checkoutLines({
      ...base,
      lines: [{ name: 'Shirt', unitAmountMinor: 1, quantity: 1 }],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.price_data.unit_amount).toBe(11500);
  });
});
