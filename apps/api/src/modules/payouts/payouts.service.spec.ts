import { ConfigService } from '@nestjs/config';
import { money } from '@eco/shared';
import { describe, expect, it, vi } from 'vitest';

import { PayoutsService } from './payouts.service.js';

const shop = {
  id: 's1',
  name: 'Casa Lino',
  status: 'ACTIVE',
  businessType: 'COMPANY',
  stripeAccountId: null as string | null,
  payoutsEnabled: false,
};

const due = {
  id: 'so1',
  fulfillmentStatus: 'DELIVERED',
  totalMinor: 11500,
  items: [{ commissionMinor: 1000 }],
  returnRequests: [],
  shop: { stripeAccountId: 'acct_1' },
  order: { currency: 'AED', providerPaymentId: 'pi_1' },
};

function setup(found: typeof shop | null = shop) {
  const prisma = {
    shop: {
      findUnique: vi.fn().mockResolvedValue(found),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    shopOrder: {
      findMany: vi.fn().mockResolvedValue([due]),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const provider = {
    createSellerAccount: vi.fn().mockResolvedValue({ accountId: 'acct_9' }),
    createSellerOnboardingLink: vi
      .fn()
      .mockResolvedValue({ url: 'https://stripe.test/x' }),
    getSellerAccount: vi.fn(),
    transfer: vi.fn().mockResolvedValue({ providerTransferId: 'tr_1' }),
  };
  const config = new ConfigService({ WEB_ORIGIN: 'http://localhost:3000' });
  const payouts = new PayoutsService(
    prisma as never,
    config as never,
    provider as never,
  );
  return { payouts, prisma, provider };
}

describe('PayoutsService.startOnboarding', () => {
  it('creates the account once, stores it and returns the provider link', async () => {
    const { payouts, prisma, provider } = setup();
    await expect(payouts.startOnboarding('u1', 'a@b.c', 'ar')).resolves.toEqual(
      { url: 'https://stripe.test/x' },
    );
    expect(prisma.shop.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', stripeAccountId: null },
      data: { stripeAccountId: 'acct_9' },
    });
    expect(provider.createSellerOnboardingLink).toHaveBeenCalledWith({
      accountId: 'acct_9',
      refreshUrl: 'http://localhost:3000/ar/account/shop/payouts',
      returnUrl: 'http://localhost:3000/ar/account/shop/payouts',
    });
  });

  it('reuses an existing account', async () => {
    const { payouts, provider } = setup({
      ...shop,
      stripeAccountId: 'acct_1',
    });
    await payouts.startOnboarding('u1', undefined, 'en');
    expect(provider.createSellerAccount).not.toHaveBeenCalled();
  });

  it('refuses a user with no shop', async () => {
    const { payouts } = setup(null);
    await expect(
      payouts.startOnboarding('u1', undefined, 'en'),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('reports a provider refusal as a setup failure', async () => {
    const { payouts, provider } = setup();
    provider.createSellerAccount.mockRejectedValue(new Error('not enabled'));
    await expect(
      payouts.startOnboarding('u1', undefined, 'en'),
    ).rejects.toMatchObject({ status: 502 });
  });
});

describe('PayoutsService.payDue', () => {
  it('transfers total minus commission after claiming the order', async () => {
    const { payouts, prisma, provider } = setup();
    await expect(payouts.payDue()).resolves.toBe(1);
    expect(provider.transfer).toHaveBeenCalledWith({
      accountId: 'acct_1',
      amount: money(10500),
      sourcePaymentId: 'pi_1',
      reference: 'so1',
      idempotencyKey: 'payout-so1',
    });
    expect(prisma.shopOrder.update).toHaveBeenCalledWith({
      where: { id: 'so1' },
      data: { payoutTransferId: 'tr_1' },
    });
  });

  it('does not transfer an order another run has claimed', async () => {
    const { payouts, prisma, provider } = setup();
    prisma.shopOrder.updateMany.mockResolvedValue({ count: 0 });
    await expect(payouts.payDue()).resolves.toBe(0);
    expect(provider.transfer).not.toHaveBeenCalled();
  });

  it('releases the claim when the transfer fails', async () => {
    const { payouts, prisma, provider } = setup();
    provider.transfer.mockRejectedValue(new Error('down'));
    await expect(payouts.payDue()).resolves.toBe(0);
    expect(prisma.shopOrder.update).toHaveBeenCalledWith({
      where: { id: 'so1' },
      data: { paidOutAt: null, payoutMinor: null },
    });
  });

  it('only looks at delivered orders past the return window with nothing open', async () => {
    const { payouts, prisma } = setup();
    await payouts.payDue(new Date('2027-01-20T00:00:00Z'));
    const { where } = prisma.shopOrder.findMany.mock.calls[0]![0];
    expect(where.deliveredAt.lt).toEqual(new Date('2027-01-13T00:00:00Z'));
    expect(where.fulfillmentStatus).toBe('DELIVERED');
    expect(where.returnRequests.none.OR[0].status.in).toContain('DISPUTED');
  });
});
