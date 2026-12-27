import { describe, expect, it, vi } from 'vitest';

import { SellerCancelService } from './seller-cancel.service.js';

function setup(opts: {
  status?: string;
  providerPaymentId?: string | null;
  fails?: boolean;
}) {
  const prisma = {
    shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop1' }) },
    shopOrder: {
      findFirst: vi.fn().mockResolvedValue({
        fulfillmentStatus: opts.status ?? 'PACKING',
        totalMinor: 11500,
        order: {
          currency: 'AED',
          providerPaymentId: opts.providerPaymentId ?? null,
        },
        items: [{ variantId: 'v1', quantity: 2 }],
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      update: vi.fn().mockResolvedValue({}),
    },
    productVariant: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  const emails = { shopOrderCancelled: vi.fn().mockResolvedValue(undefined) };
  const refund = opts.fails
    ? vi.fn().mockRejectedValue(new Error('down'))
    : vi.fn().mockResolvedValue({ providerRefundId: 're_1' });
  const service = new SellerCancelService(
    prisma as never,
    emails as never,
    { refund } as never,
  );
  return { service, prisma, emails, refund };
}

describe('SellerCancelService', () => {
  it('refunds the whole shop part, restocks and tells the customer', async () => {
    const t = setup({ providerPaymentId: 'pi_1' });
    await t.service.cancel('u', 'so1', 'out of stock');
    expect(t.refund).toHaveBeenCalledWith({
      providerPaymentId: 'pi_1',
      amount: { amountMinor: 11500, currency: 'AED' },
      idempotencyKey: 'cancel-so1',
    });
    expect(t.prisma.productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1' },
      data: { stock: { increment: 2 } },
    });
    expect(t.emails.shopOrderCancelled).toHaveBeenCalledWith('so1');
  });

  it('does not call the provider for a test payment', async () => {
    const t = setup({});
    await t.service.cancel('u', 'so1', 'out of stock');
    expect(t.refund).not.toHaveBeenCalled();
    expect(t.prisma.productVariant.updateMany).toHaveBeenCalled();
  });

  it('puts the order back when the refund fails', async () => {
    const t = setup({ providerPaymentId: 'pi_1', fails: true });
    await expect(t.service.cancel('u', 'so1', 'x y z')).rejects.toMatchObject({
      response: { code: 'REFUND_FAILED' },
    });
    expect(t.prisma.shopOrder.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'so1', fulfillmentStatus: 'CANCELED' },
      data: {
        fulfillmentStatus: 'PACKING',
        cancelledAt: null,
        cancelReason: null,
      },
    });
    expect(t.prisma.productVariant.updateMany).not.toHaveBeenCalled();
  });

  it('refuses once shipped', async () => {
    const t = setup({ status: 'SHIPPED', providerPaymentId: 'pi_1' });
    await expect(t.service.cancel('u', 'so1', 'x y z')).rejects.toMatchObject({
      response: { code: 'INVALID_STATE' },
    });
    expect(t.refund).not.toHaveBeenCalled();
  });
});
