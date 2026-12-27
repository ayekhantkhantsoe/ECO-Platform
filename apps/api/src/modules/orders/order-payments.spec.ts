import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { money } from '@eco/shared';
import { describe, expect, it, vi } from 'vitest';

import { OrderPayments } from './order-payments.js';

function setup(order: Record<string, unknown> | null, claimed = 1) {
  const prisma = {
    order: {
      findFirst: vi.fn().mockResolvedValue(order),
      findUnique: vi.fn().mockResolvedValue(order),
      updateMany: vi.fn().mockResolvedValue({ count: claimed }),
    },
  };
  const provider = {
    createCheckout: vi.fn().mockResolvedValue({ url: 'https://pay.test/x' }),
    parseWebhook: vi.fn(),
    refund: vi.fn().mockResolvedValue({ providerRefundId: 're_1' }),
    createSellerAccount: vi.fn(),
    createSellerOnboardingLink: vi.fn(),
    getSellerAccount: vi.fn(),
    transfer: vi.fn(),
  };
  const orders = { expireUnpaid: vi.fn().mockResolvedValue(0) };
  const emails = { orderPaid: vi.fn().mockResolvedValue(undefined) };
  const config = new ConfigService({
    WEB_ORIGIN: 'http://localhost:3000,https://eco.example',
    NODE_ENV: 'development',
    STRIPE_SECRET_KEY: 'sk_test_x',
    STRIPE_WEBHOOK_SECRET: 'whsec_x',
  });
  const payments = new OrderPayments(
    prisma as never,
    config as never,
    orders as never,
    emails as never,
    provider as never,
  );
  return { payments, prisma, provider, orders, emails };
}

const open = {
  id: 'o1',
  number: 'ECO-1',
  totalMinor: 11500,
  currency: 'AED',
  paymentStatus: 'REQUIRES_PAYMENT',
  createdAt: new Date(),
  user: { email: 'a@b.c' },
};

const paid = {
  type: 'paid' as const,
  orderId: 'o1',
  providerPaymentId: 'pi_1',
  amount: money(11500),
};

describe('startCheckout', () => {
  it('sends the customer to the hosted page with return links in their language', async () => {
    const { payments, provider } = setup(open);
    await expect(payments.startCheckout('u1', 'o1', 'ar')).resolves.toEqual({
      url: 'https://pay.test/x',
    });
    expect(provider.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: money(11500),
        successUrl: 'http://localhost:3000/ar/account/orders/o1?paid=1',
        cancelUrl: 'http://localhost:3000/ar/checkout/pay/o1',
        customerEmail: 'a@b.c',
      }),
    );
  });

  it('falls back to English for an unknown language', async () => {
    const { payments, provider } = setup(open);
    await payments.startCheckout('u1', 'o1', 'zz');
    expect(provider.createCheckout.mock.calls[0]![0].successUrl).toContain(
      '/en/',
    );
  });

  it('is a 404 for somebody else’s order', async () => {
    const { payments } = setup(null);
    await expect(payments.startCheckout('u1', 'o1', 'en')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('refuses an order that is already paid', async () => {
    const { payments, provider } = setup({
      ...open,
      paymentStatus: 'SUCCEEDED',
    });
    await expect(payments.startCheckout('u1', 'o1', 'en')).rejects.toThrow(
      ConflictException,
    );
    expect(provider.createCheckout).not.toHaveBeenCalled();
  });

  it('cancels and refuses an order that waited too long', async () => {
    const { payments, orders, provider } = setup({
      ...open,
      createdAt: new Date(Date.now() - 31 * 60_000),
    });
    await expect(
      payments.startCheckout('u1', 'o1', 'en'),
    ).rejects.toMatchObject({ response: { code: 'EXPIRED' } });
    expect(orders.expireUnpaid).toHaveBeenCalled();
    expect(provider.createCheckout).not.toHaveBeenCalled();
  });
});

describe('handle (verified webhook)', () => {
  it('marks the order paid and sends the emails', async () => {
    const { payments, prisma, emails } = setup(open, 1);
    await payments.handle(paid);
    expect(prisma.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'o1', paymentStatus: 'REQUIRES_PAYMENT' },
      }),
    );
    expect(emails.orderPaid).toHaveBeenCalledWith('o1');
  });

  it('does nothing the second time the same event arrives', async () => {
    const { payments, emails, provider } = setup(
      { ...open, paymentStatus: 'SUCCEEDED' },
      0,
    );
    await payments.handle(paid);
    expect(emails.orderPaid).not.toHaveBeenCalled();
    expect(provider.refund).not.toHaveBeenCalled();
  });

  it('refunds a payment that arrives after the order was cancelled', async () => {
    const { payments, provider, emails } = setup(
      { ...open, paymentStatus: 'CANCELED' },
      0,
    );
    await payments.handle(paid);
    expect(provider.refund).toHaveBeenCalledWith({
      providerPaymentId: 'pi_1',
      amount: money(11500),
      idempotencyKey: 'late-o1',
    });
    expect(emails.orderPaid).not.toHaveBeenCalled();
  });

  it('never marks an order paid for a different amount', async () => {
    const { payments, prisma } = setup(open);
    await payments.handle({ ...paid, amount: money(100) });
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
  });

  it('ignores events it does not act on', async () => {
    const { payments, prisma } = setup(open);
    await payments.handle({ type: 'ignored' });
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
  });
});

describe('options', () => {
  it('offers cards only when both Stripe keys are set', () => {
    expect(setup(open).payments.options()).toEqual({
      card: true,
      testPayments: true,
    });
  });
});
