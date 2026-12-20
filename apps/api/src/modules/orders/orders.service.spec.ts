import type { ConfigService } from '@nestjs/config';

import type { PrismaService } from '../../prisma/prisma.service.js';
import type { OrderEmails } from './order-emails.js';
import { OrdersService } from './orders.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const USER = '7f1d2c3b-0000-4000-8000-000000000001';
const ORDER = '7f1d2c3b-0000-4000-8000-0000000000c1';

function setup(env: Record<string, string | undefined> = {}) {
  const prisma = {
    order: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
    orderItem: {
      findMany: vi.fn().mockResolvedValue([
        { variantId: 'v1', quantity: 2 },
        { variantId: 'v2', quantity: 1 },
      ]),
    },
    productVariant: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    shopOrder: {
      findFirst: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-1' }) },
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  const config = { get: (key: string) => env[key] };
  const emails = {
    orderPaid: vi.fn().mockResolvedValue(undefined),
    shopOrderMoved: vi.fn().mockResolvedValue(undefined),
  };
  const service = new OrdersService(
    prisma as unknown as PrismaService,
    config as unknown as ConfigService<never, true>,
    emails as unknown as OrderEmails,
  );
  return { service, prisma, emails };
}

describe('OrdersService.testPay', () => {
  it('marks only an unpaid order of the caller paid', async () => {
    const { service, prisma, emails } = setup({ NODE_ENV: 'development' });
    await service.testPay(USER, ORDER);
    expect(prisma.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: ORDER,
        userId: USER,
        paymentStatus: 'REQUIRES_PAYMENT',
        createdAt: { gte: expect.any(Date) },
      },
      data: { paymentStatus: 'SUCCEEDED', paidAt: expect.any(Date) },
    });
    expect(emails.orderPaid).toHaveBeenCalledWith(ORDER);
  });

  it('cancels and refuses an order that waited too long (409 EXPIRED)', async () => {
    const { service, prisma, emails } = setup({ NODE_ENV: 'development' });
    prisma.order.updateMany.mockResolvedValue({ count: 0 });
    prisma.order.findFirst.mockResolvedValue({
      paymentStatus: 'REQUIRES_PAYMENT',
    });
    await expect(service.testPay(USER, ORDER)).rejects.toMatchObject({
      response: { code: 'EXPIRED' },
    });
    // It looked for stale orders to cancel (and give their stock back).
    expect(prisma.order.findMany).toHaveBeenCalled();
    expect(emails.orderPaid).not.toHaveBeenCalled();
  });

  it('is switched off in production unless enabled', async () => {
    const { service, prisma } = setup({ NODE_ENV: 'production' });
    await expect(service.testPay(USER, ORDER)).rejects.toMatchObject({
      response: { code: 'DISABLED' },
    });
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
  });

  it("says 404 for someone else's order and 409 for one already paid", async () => {
    const { service, prisma } = setup({ NODE_ENV: 'development' });
    prisma.order.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.testPay(USER, ORDER)).rejects.toMatchObject({
      status: 404,
    });
    prisma.order.findFirst.mockResolvedValue({ paymentStatus: 'SUCCEEDED' });
    await expect(service.testPay(USER, ORDER)).rejects.toMatchObject({
      response: { code: 'INVALID_STATE' },
    });
  });
});

describe('OrdersService.cancelUnpaid', () => {
  it('cancels and gives the stock back', async () => {
    const { service, prisma } = setup();
    await service.cancelUnpaid(USER, ORDER);
    expect(prisma.productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1' },
      data: { stock: { increment: 2 } },
    });
    expect(prisma.productVariant.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.shopOrder.updateMany).toHaveBeenCalledWith({
      where: { orderId: ORDER },
      data: { fulfillmentStatus: 'CANCELED' },
    });
  });

  it('does not touch stock when the order was not cancellable', async () => {
    const { service, prisma } = setup();
    prisma.order.updateMany.mockResolvedValue({ count: 0 });
    prisma.order.findFirst.mockResolvedValue({ paymentStatus: 'SUCCEEDED' });
    await expect(service.cancelUnpaid(USER, ORDER)).rejects.toMatchObject({
      response: { code: 'INVALID_STATE' },
    });
    expect(prisma.productVariant.updateMany).not.toHaveBeenCalled();
  });
});

describe('OrdersService.expireUnpaid', () => {
  const NOW = new Date('2026-12-20T10:00:00Z');

  it('looks only at unpaid orders older than the limit', async () => {
    const { service, prisma } = setup();
    await service.expireUnpaid(NOW);
    expect(prisma.order.findMany.mock.calls[0]?.[0].where).toEqual({
      paymentStatus: 'REQUIRES_PAYMENT',
      createdAt: { lt: new Date('2026-12-20T09:30:00Z') },
    });
  });

  it('cancels each stale order and returns its stock, once', async () => {
    const { service, prisma } = setup();
    prisma.order.findMany.mockResolvedValue([{ id: 'o1' }, { id: 'o2' }]);
    // o2 was paid or cancelled by someone else a moment ago: the claim fails, nothing is restocked.
    prisma.order.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await expect(service.expireUnpaid(NOW)).resolves.toBe(1);
    expect(prisma.productVariant.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.shopOrder.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.order.updateMany.mock.calls[0]?.[0].where).toEqual({
      id: 'o1',
      paymentStatus: 'REQUIRES_PAYMENT',
      createdAt: { lt: new Date('2026-12-20T09:30:00Z') },
    });
  });
});

describe('OrdersService seller side', () => {
  it('needs a shop', async () => {
    const { service, prisma } = setup();
    prisma.shop.findUnique.mockResolvedValue(null);
    await expect(service.sellerList(USER)).rejects.toMatchObject({
      response: { code: 'NO_SHOP' },
    });
  });

  it('lists only paid orders of the shop', async () => {
    const { service, prisma } = setup();
    await service.sellerList(USER);
    expect(prisma.shopOrder.findMany.mock.calls[0]?.[0].where).toEqual({
      shopId: 'shop-1',
      order: { paymentStatus: 'SUCCEEDED' },
    });
  });

  it('moves one step at a time, guarded by the status it read', async () => {
    const { service, prisma, emails } = setup();
    prisma.shopOrder.findFirst.mockResolvedValue({
      fulfillmentStatus: 'UNFULFILLED',
    });
    await service.advance(USER, 's1');
    expect(prisma.shopOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', fulfillmentStatus: 'UNFULFILLED' },
      data: { fulfillmentStatus: 'PACKING' },
    });
    expect(emails.shopOrderMoved).toHaveBeenCalledWith('s1', 'PACKING');
  });

  it('cannot move past delivered or take a lost race', async () => {
    const { service, prisma } = setup();
    prisma.shopOrder.findFirst.mockResolvedValue({
      fulfillmentStatus: 'DELIVERED',
    });
    await expect(service.advance(USER, 's1')).rejects.toMatchObject({
      response: { code: 'INVALID_STATE' },
    });

    prisma.shopOrder.findFirst.mockResolvedValue({
      fulfillmentStatus: 'PACKING',
    });
    prisma.shopOrder.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.advance(USER, 's1')).rejects.toMatchObject({
      response: { code: 'INVALID_STATE' },
    });
  });

  it("answers 404 for another shop's order", async () => {
    const { service, prisma } = setup();
    prisma.shopOrder.findFirst.mockResolvedValue(null);
    await expect(service.advance(USER, 's1')).rejects.toMatchObject({
      status: 404,
    });
  });
});
