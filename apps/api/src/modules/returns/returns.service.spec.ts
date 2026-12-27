import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { ReturnsService } from './returns.service.js';

const DAY = 86_400_000;

type Fn = ReturnType<typeof vi.fn>;

function setup(opts: {
  shopOrder?: Record<string, unknown> | null;
  used?: { orderItemId: string; _sum: { quantity: number } }[];
  updateCount?: number;
  returnRow?: Record<string, unknown> | null;
  providerPaymentId?: string | null;
  refundFails?: boolean;
}) {
  const created: { data: Record<string, unknown> }[] = [];
  const base = {
    shopOrder: { findFirst: vi.fn().mockResolvedValue(opts.shopOrder ?? null) },
    returnItem: {
      groupBy: vi.fn().mockResolvedValue(opts.used ?? []),
    },
    returnRequest: {
      create: vi.fn((args: { data: Record<string, unknown> }) => {
        created.push(args);
        return Promise.resolve({ id: 'r1' });
      }),
      findFirst: vi.fn().mockResolvedValue(opts.returnRow ?? null),
      updateMany: vi.fn().mockResolvedValue({ count: opts.updateCount ?? 1 }),
      count: vi.fn().mockResolvedValue(opts.returnRow ? 1 : 0),
    },
    order: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        providerPaymentId: opts.providerPaymentId ?? null,
        currency: 'AED',
      }),
    },
    shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop1' }) },
    productVariant: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(base)),
  };
  const emails = {
    toShop: vi.fn().mockResolvedValue(undefined),
    toCustomer: vi.fn().mockResolvedValue(undefined),
  };
  const refund: Fn = opts.refundFails
    ? vi.fn().mockRejectedValue(new Error('stripe down'))
    : vi.fn().mockResolvedValue({ providerRefundId: 're_1' });
  const service = new ReturnsService(
    base as never,
    emails as never,
    { refund } as never,
  );
  return { service, base, emails, refund, created };
}

const delivered = (daysAgo: number, extra: Record<string, unknown> = {}) => ({
  id: 'so1',
  shopId: 'shop1',
  fulfillmentStatus: 'DELIVERED',
  deliveredAt: new Date(Date.now() - daysAgo * DAY),
  deliveryMinor: 1500,
  shop: { id: 'shop1', slug: 's', name: 'S' },
  order: {
    id: 'o1',
    number: 'ECO-1',
    currency: 'AED',
    paymentStatus: 'SUCCEEDED',
  },
  items: [
    {
      id: 'i1',
      name: {},
      options: {},
      imageUrl: null,
      unitPriceMinor: 5000,
      quantity: 2,
    },
    {
      id: 'i2',
      name: {},
      options: {},
      imageUrl: null,
      unitPriceMinor: 3000,
      quantity: 1,
    },
  ],
  ...extra,
});

const row = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 'r1',
  number: 'RET-1',
  status,
  reason: 'FAULTY',
  note: 'n',
  sellerNote: null,
  disputeNote: null,
  staffNote: null,
  refundMinor: 5000,
  refundedAt: null,
  providerRefundId: null,
  shopOrderId: 'so1',
  shop: { id: 'shop1', slug: 's', name: 'S' },
  user: { fullName: 'A', email: 'a@x.ae' },
  shopOrder: { order: { id: 'o1', number: 'ECO-1', currency: 'AED' } },
  items: [],
  createdAt: new Date(),
  updatedAt: new Date(),
  ...extra,
});

const input = (
  reason: string,
  items: { orderItemId: string; quantity: number }[],
) => ({ shopOrderId: 'so1', reason, note: 'x', items }) as never;

describe('ReturnsService.create', () => {
  it('refunds item prices only for change of mind', async () => {
    const t = setup({ shopOrder: delivered(1), returnRow: row('REQUESTED') });
    await t.service.create(
      'u1',
      input('CHANGED_MIND', [
        { orderItemId: 'i1', quantity: 2 },
        { orderItemId: 'i2', quantity: 1 },
      ]),
    );
    expect(t.created[0]!.data.refundMinor).toBe(13000);
  });

  it('adds the delivery fee when the seller is at fault and everything goes back', async () => {
    const t = setup({ shopOrder: delivered(1), returnRow: row('REQUESTED') });
    await t.service.create(
      'u1',
      input('WRONG_ITEM', [
        { orderItemId: 'i1', quantity: 2 },
        { orderItemId: 'i2', quantity: 1 },
      ]),
    );
    expect(t.created[0]!.data.refundMinor).toBe(14500);
  });

  it('does not refund delivery for a partial return', async () => {
    const t = setup({ shopOrder: delivered(1), returnRow: row('REQUESTED') });
    await t.service.create(
      'u1',
      input('FAULTY', [{ orderItemId: 'i1', quantity: 1 }]),
    );
    expect(t.created[0]!.data.refundMinor).toBe(5000);
  });

  it('refuses after the 7 day window', async () => {
    const t = setup({ shopOrder: delivered(8) });
    await expect(
      t.service.create(
        'u1',
        input('FAULTY', [{ orderItemId: 'i1', quantity: 1 }]),
      ),
    ).rejects.toMatchObject({ response: { code: 'WINDOW_CLOSED' } });
  });

  it('refuses when the order is not delivered', async () => {
    const t = setup({
      shopOrder: delivered(1, { fulfillmentStatus: 'SHIPPED' }),
    });
    await expect(t.service.options('u1', 'so1')).rejects.toMatchObject({
      response: { code: 'NOT_DELIVERED' },
    });
  });

  it('refuses more than what is still available', async () => {
    const t = setup({
      shopOrder: delivered(1),
      used: [{ orderItemId: 'i1', _sum: { quantity: 1 } }],
    });
    await expect(
      t.service.create(
        'u1',
        input('FAULTY', [{ orderItemId: 'i1', quantity: 2 }]),
      ),
    ).rejects.toMatchObject({ response: { code: 'QUANTITY_UNAVAILABLE' } });
  });

  it('refuses an item from another order and repeated lines', async () => {
    const t = setup({ shopOrder: delivered(1) });
    await expect(
      t.service.create(
        'u1',
        input('FAULTY', [{ orderItemId: 'zzz', quantity: 1 }]),
      ),
    ).rejects.toMatchObject({ response: { code: 'INVALID_ITEMS' } });
    await expect(
      t.service.create(
        'u1',
        input('FAULTY', [
          { orderItemId: 'i1', quantity: 1 },
          { orderItemId: 'i1', quantity: 1 },
        ]),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('is a 404 for somebody else’s order', async () => {
    const t = setup({ shopOrder: null });
    await expect(
      t.service.create(
        'u1',
        input('FAULTY', [{ orderItemId: 'i1', quantity: 1 }]),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('tells the shop owner', async () => {
    const t = setup({ shopOrder: delivered(1), returnRow: row('REQUESTED') });
    await t.service.create(
      'u1',
      input('FAULTY', [{ orderItemId: 'i1', quantity: 1 }]),
    );
    expect(t.emails.toShop).toHaveBeenCalledWith('r1', 'REQUESTED');
  });
});

describe('ReturnsService decisions', () => {
  it('approve moves REQUESTED to APPROVED and emails the customer', async () => {
    const t = setup({ returnRow: row('APPROVED') });
    await t.service.approve('seller1', 'r1');
    expect(t.base.returnRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', shopId: 'shop1', status: { in: ['REQUESTED'] } },
      data: { status: 'APPROVED' },
    });
    expect(t.emails.toCustomer).toHaveBeenCalledWith('r1', 'APPROVED');
  });

  it('a second click is a 409, a stranger’s id is a 404', async () => {
    const stale = setup({ updateCount: 0, returnRow: row('APPROVED') });
    await expect(stale.service.reject('s', 'r1', 'no')).rejects.toMatchObject({
      response: { code: 'INVALID_STATE' },
    });
    const stranger = setup({ updateCount: 0, returnRow: null });
    await expect(
      stranger.service.reject('s', 'r1', 'no'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('received refunds through the provider with a per-return idempotency key', async () => {
    const t = setup({
      returnRow: row('APPROVED'),
      providerPaymentId: 'pi_1',
    });
    await t.service.received('seller1', 'r1');
    expect(t.refund).toHaveBeenCalledWith({
      providerPaymentId: 'pi_1',
      amount: { amountMinor: 5000, currency: 'AED' },
      idempotencyKey: 'return-r1',
    });
    const update = t.base.returnRequest.updateMany.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(update.data).toMatchObject({
      status: 'REFUNDED',
      providerRefundId: 're_1',
    });
    expect(t.emails.toCustomer).toHaveBeenCalledWith('r1', 'REFUNDED');
  });

  it('records a test-payment refund without calling the provider', async () => {
    const t = setup({ returnRow: row('APPROVED'), providerPaymentId: null });
    await t.service.received('seller1', 'r1');
    expect(t.refund).not.toHaveBeenCalled();
    const update = t.base.returnRequest.updateMany.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(update.data).toMatchObject({
      status: 'REFUNDED',
      providerRefundId: null,
    });
  });

  it('keeps the status when the provider fails, so it can be retried', async () => {
    const t = setup({
      returnRow: row('APPROVED'),
      providerPaymentId: 'pi_1',
      refundFails: true,
    });
    await expect(t.service.received('seller1', 'r1')).rejects.toMatchObject({
      response: { code: 'REFUND_FAILED' },
    });
    expect(t.base.returnRequest.updateMany).not.toHaveBeenCalled();
    expect(t.emails.toCustomer).not.toHaveBeenCalled();
  });

  it('will not refund a return that is not approved', async () => {
    const t = setup({ returnRow: row('REQUESTED'), providerPaymentId: 'pi_1' });
    await expect(t.service.received('seller1', 'r1')).rejects.toMatchObject({
      response: { code: 'INVALID_STATE' },
    });
    expect(t.refund).not.toHaveBeenCalled();
  });

  it('staff refund only a disputed return and keep their note', async () => {
    const t = setup({ returnRow: row('DISPUTED'), providerPaymentId: 'pi_1' });
    await t.service.resolve('r1', 'REFUND', 'seller was wrong');
    const update = t.base.returnRequest.updateMany.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(update.data).toMatchObject({
      staffNote: 'seller was wrong',
      status: 'REFUNDED',
    });
  });

  it('staff can uphold: the return is closed and the customer told', async () => {
    const t = setup({ returnRow: row('CLOSED') });
    await t.service.resolve('r1', 'UPHOLD', 'fair');
    expect(t.emails.toCustomer).toHaveBeenCalledWith('r1', 'CLOSED');
  });

  it('dispute needs REJECTED and warns the shop', async () => {
    const t = setup({ returnRow: row('DISPUTED') });
    await t.service.dispute('u1', 'r1', 'unfair');
    expect(t.base.returnRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', userId: 'u1', status: { in: ['REJECTED'] } },
      data: { disputeNote: 'unfair', status: 'DISPUTED' },
    });
    expect(t.emails.toShop).toHaveBeenCalledWith('r1', 'DISPUTED');
  });

  it('cancel only works before the item is received', async () => {
    const t = setup({ returnRow: row('CANCELED') });
    await t.service.cancel('u1', 'r1');
    expect(t.base.returnRequest.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'r1',
        userId: 'u1',
        status: { in: ['REQUESTED', 'APPROVED'] },
      },
      data: { status: 'CANCELED' },
    });
  });
});

describe('ReturnsService commission and restock', () => {
  const withItems = () =>
    row('APPROVED', {
      items: [
        {
          orderItemId: 'i1',
          quantity: 1,
          orderItem: {
            name: {},
            options: {},
            imageUrl: null,
            unitPriceMinor: 5000,
            quantity: 2,
            variantId: 'v1',
            commissionMinor: 1000,
          },
        },
      ],
    });

  it('reverses commission in proportion and leaves stock alone by default', async () => {
    const t = setup({ returnRow: withItems() });
    await t.service.received('seller1', 'r1');
    const update = t.base.returnRequest.updateMany.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(update.data).toMatchObject({
      commissionReversedMinor: 500,
      restocked: false,
    });
    expect(t.base.productVariant.updateMany).not.toHaveBeenCalled();
  });

  it('puts the items back on sale when the shop asks', async () => {
    const t = setup({ returnRow: withItems() });
    await t.service.received('seller1', 'r1', true);
    expect(t.base.productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1' },
      data: { stock: { increment: 1 } },
    });
  });
});
