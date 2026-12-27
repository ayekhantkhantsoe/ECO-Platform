import { describe, expect, it, vi } from 'vitest';

import { ConversationsService, quoteStatus } from './conversations.service.js';

const item = {
  variantId: 'v1',
  productSlug: 'mug',
  name: { en: 'Mug' },
  options: {},
  sku: 'M1',
  imageUrl: null,
  listPriceMinor: 5000,
  quantity: 2,
};

const quoteRow = {
  id: 'q1',
  orderId: null as string | null,
  currency: 'AED',
  itemsMinor: 8000,
  deliveryMinor: 1500,
  totalMinor: 9500,
  items: [{ ...item, unitPriceMinor: 4000 }],
  thread: { shopId: 's1' },
};

function setup(
  opts: {
    claimed?: number;
    stock?: number;
    quote?: typeof quoteRow;
    threadQuotes?: unknown[];
    variants?: unknown[];
  } = {},
) {
  const prisma = {
    quote: {
      findFirst: vi.fn().mockResolvedValue(opts.quote ?? quoteRow),
      updateMany: vi.fn().mockResolvedValue({ count: opts.claimed ?? 1 }),
      update: vi.fn(),
      create: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    address: {
      findFirst: vi.fn().mockResolvedValue({ countryCode: 'AE' }),
    },
    productVariant: {
      updateMany: vi.fn().mockResolvedValue({ count: opts.stock ?? 1 }),
      findMany: vi.fn().mockResolvedValue(opts.variants ?? []),
    },
    order: { create: vi.fn().mockResolvedValue({ id: 'o1' }) },
    shop: { findUnique: vi.fn().mockResolvedValue({ id: 's1' }) },
    requestThread: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: 't1' }),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findFirst: vi.fn().mockResolvedValue({
        id: 't1',
        number: 'REQ-1',
        type: 'NEGOTIATION',
        status: 'AWAITING_SHOP',
        updatedAt: new Date(),
        items: [item],
        shop: { name: 'Casa Lino', slug: 'casa-lino' },
        user: { fullName: 'Mina' },
        messages: [],
        quotes: opts.threadQuotes ?? [],
      }),
    },
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: typeof prisma) => unknown) =>
    fn(prisma),
  );
  const emails = {
    toShop: vi.fn().mockResolvedValue(undefined),
    toCustomer: vi.fn().mockResolvedValue(undefined),
  };
  const service = new ConversationsService(prisma as never, emails as never);
  return { service, prisma };
}

const variant = (ownerId: string) => ({
  id: 'v1',
  sku: 'M1',
  options: {},
  priceMinor: 5000,
  stock: 5,
  product: {
    slug: 'mug',
    name: { en: 'Mug' },
    images: [],
    status: 'ACTIVE',
    hiddenAt: null,
    shop: { id: 's1', name: 'Casa Lino', status: 'ACTIVE', ownerId },
  },
});

const request = {
  type: 'NEGOTIATION' as const,
  items: [{ variantId: 'v1', quantity: 1 }],
  proposalMinor: 4000,
  message: 'Can you do 40?',
};

describe('ConversationsService.create', () => {
  it('opens a thread with the shop that sells the item', async () => {
    const { service, prisma } = setup({ variants: [variant('seller')] });
    await expect(service.create('u1', request)).resolves.toEqual({ id: 't1' });
    expect(prisma.requestThread.create.mock.calls[0]![0].data.shopId).toBe(
      's1',
    );
  });

  it('refuses a request to your own shop (M9)', async () => {
    const { service } = setup({ variants: [variant('u1')] });
    await expect(service.create('u1', request)).rejects.toMatchObject({
      response: { code: 'OWN_PRODUCT' },
    });
  });
});

describe('ConversationsService.quote', () => {
  const input = { unitPricesMinor: [4000], deliveryMinor: 1500, note: '' };

  it('adds the next version and supersedes the open one', async () => {
    const { service, prisma } = setup({
      threadQuotes: [
        {
          version: 1,
          status: 'SENT',
          order: null,
          items: [],
          expiresAt: new Date(),
          createdAt: new Date(),
        },
      ],
    });
    await service.quote('seller', 't1', input);
    expect(prisma.quote.updateMany).toHaveBeenCalledWith({
      where: { threadId: 't1', status: 'SENT' },
      data: { status: 'SUPERSEDED' },
    });
    expect(prisma.quote.create.mock.calls[0]![0].data).toMatchObject({
      version: 2,
      itemsMinor: 8000,
      totalMinor: 9500,
    });
  });

  it('cannot replace an accepted quote', async () => {
    const { service } = setup({
      threadQuotes: [
        {
          version: 1,
          status: 'ACCEPTED',
          order: { paymentStatus: 'SUCCEEDED' },
        },
      ],
    });
    await expect(service.quote('seller', 't1', input)).rejects.toMatchObject({
      response: { code: 'ALREADY_ACCEPTED' },
    });
  });
});

describe('ConversationsService.accept', () => {
  it('takes stock and makes an order at the quoted price with commission', async () => {
    const { service, prisma } = setup();
    await expect(service.accept('u1', 't1', 1, 'a1')).resolves.toEqual({
      orderId: 'o1',
    });
    const data = prisma.order.create.mock.calls[0]![0].data;
    expect(data.totalMinor).toBe(9500);
    expect(data.shopOrders.create.items.create[0]).toMatchObject({
      unitPriceMinor: 4000,
      lineTotalMinor: 8000,
      commissionMinor: 800,
    });
  });

  it('refuses a quote that is no longer open', async () => {
    const { service, prisma } = setup({ claimed: 0 });
    await expect(service.accept('u1', 't1', 1, 'a1')).rejects.toMatchObject({
      response: { code: 'QUOTE_UNAVAILABLE' },
    });
    expect(prisma.order.create).not.toHaveBeenCalled();
  });

  it('refuses when the stock has gone', async () => {
    const { service, prisma } = setup({ stock: 0 });
    await expect(service.accept('u1', 't1', 1, 'a1')).rejects.toMatchObject({
      response: { code: 'UNAVAILABLE' },
    });
    expect(prisma.order.create).not.toHaveBeenCalled();
  });

  it('answers a repeat with the same order', async () => {
    const { service, prisma } = setup({
      quote: { ...quoteRow, orderId: 'o9' },
    });
    await expect(service.accept('u1', 't1', 1, 'a1')).resolves.toEqual({
      orderId: 'o9',
    });
    expect(prisma.order.create).not.toHaveBeenCalled();
  });
});

describe('quoteStatus', () => {
  const now = new Date('2027-01-02T00:00:00Z');
  const past = new Date('2027-01-01T00:00:00Z');

  it('follows the clock and the order', () => {
    expect(quoteStatus({ status: 'SENT', expiresAt: past }, now)).toBe(
      'EXPIRED',
    );
    const accepted = { status: 'ACCEPTED' as const, expiresAt: past };
    expect(
      quoteStatus({ ...accepted, order: { paymentStatus: 'SUCCEEDED' } }, now),
    ).toBe('PAID');
    expect(
      quoteStatus({ ...accepted, order: { paymentStatus: 'CANCELED' } }, now),
    ).toBe('EXPIRED');
  });
});
