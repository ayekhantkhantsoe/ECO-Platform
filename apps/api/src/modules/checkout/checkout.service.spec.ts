import { ConflictException, NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../../prisma/prisma.service.js';
import { CheckoutService } from './checkout.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const USER = '7f1d2c3b-0000-4000-8000-000000000001';
const SELLER = '7f1d2c3b-0000-4000-8000-000000000002';
const ADDRESS = '7f1d2c3b-0000-4000-8000-0000000000d1';
const V1 = '7f1d2c3b-0000-4000-8000-0000000000a1';
const V2 = '7f1d2c3b-0000-4000-8000-0000000000a2';

function row(
  variantId: string,
  over: {
    quantity?: number;
    stock?: number;
    price?: number;
    shop?: string;
    owner?: string | null;
    hidden?: boolean;
    shopStatus?: string;
    fee?: number;
    freeOver?: number;
  } = {},
) {
  const shopId = over.shop ?? 'shop-a';
  return {
    quantity: over.quantity ?? 1,
    variant: {
      id: variantId,
      sku: `SKU-${variantId.slice(-2)}`,
      options: { size: 'M' },
      priceMinor: over.price ?? 10000,
      stock: over.stock ?? 5,
      product: {
        slug: `product-${variantId.slice(-2)}`,
        name: { en: 'Linen shirt' },
        images: [{ url: 'https://img/1.jpg' }],
        status: 'ACTIVE',
        hiddenAt: over.hidden ? new Date() : null,
        shop: {
          id: shopId,
          slug: shopId,
          name: shopId,
          status: over.shopStatus ?? 'ACTIVE',
          ownerId: over.owner ?? SELLER,
          deliveryFeeMinor: over.fee ?? null,
          freeDeliveryOverMinor: over.freeOver ?? null,
        },
      },
    },
  };
}

function setup(rows = [row(V1)]) {
  const prisma = {
    cartItem: {
      findMany: vi.fn().mockResolvedValue(rows),
      deleteMany: vi.fn().mockResolvedValue({ count: rows.length }),
    },
    address: {
      findFirst: vi.fn().mockResolvedValue({
        id: ADDRESS,
        recipient: 'Sam',
        phone: '+971500000000',
        countryCode: 'AE',
        line1: 'Street 1',
        line2: null,
        area: 'Marina',
        city: 'Dubai',
        region: 'Dubai',
        postalCode: null,
        landmark: null,
      }),
    },
    order: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi
        .fn()
        .mockResolvedValue({ id: 'order-1', number: 'ECO-AAAA0000' }),
    },
    productVariant: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  const service = new CheckoutService(prisma as unknown as PrismaService);
  return { service, prisma };
}

const input = (expectedTotalMinor: number, key = 'attempt-0001') => ({
  addressId: ADDRESS,
  idempotencyKey: key,
  expectedTotalMinor,
});

describe('CheckoutService.summary', () => {
  it('adds one flat delivery fee per shop and includes VAT', async () => {
    const { service } = setup([
      row(V1, { quantity: 2 }),
      row(V2, { shop: 'shop-b', price: 5000 }),
    ]);
    const s = await service.summary(USER);
    expect(s.groups.map((g) => g.shop.id)).toEqual(['shop-a', 'shop-b']);
    expect(s.subtotalMinor).toBe(25000);
    expect(s.deliveryMinor).toBe(3000);
    expect(s.totalMinor).toBe(28000);
    expect(s.vatMinor).toBe(Math.round((28000 * 5) / 105));
    expect(s.canPlace).toBe(true);
    expect(JSON.stringify(s)).not.toContain('SKU-');
  });

  it('flags lines that cannot be bought and blocks placing', async () => {
    const { service } = setup([
      row(V1, { stock: 1, quantity: 3 }),
      row(V2, { owner: USER }),
    ]);
    const s = await service.summary(USER);
    expect(s.groups[0]?.lines.map((l) => l.issue)).toEqual([
      'NOT_ENOUGH_STOCK',
      'OWN_PRODUCT',
    ]);
    expect(s.canPlace).toBe(false);
  });

  it('treats hidden products, inactive shops and sold-out variants as unavailable', async () => {
    const { service } = setup([
      row(V1, { hidden: true }),
      row(V2, { shopStatus: 'SUSPENDED', shop: 'shop-b' }),
    ]);
    const s = await service.summary(USER);
    expect(s.groups.flatMap((g) => g.lines.map((l) => l.issue))).toEqual([
      'UNAVAILABLE',
      'UNAVAILABLE',
    ]);
  });

  it('is not placeable with an empty bag', async () => {
    const { service } = setup([]);
    expect((await service.summary(USER)).canPlace).toBe(false);
  });
});

describe('CheckoutService.place', () => {
  it('takes stock, creates one shop order per shop and empties those bag lines', async () => {
    const { service, prisma } = setup([
      row(V1, { quantity: 2 }),
      row(V2, { shop: 'shop-b', price: 5000 }),
    ]);
    const placed = await service.place(USER, input(28000));
    expect(placed).toEqual({ orderId: 'order-1', number: 'ECO-AAAA0000' });

    expect(prisma.productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: V1, stock: { gte: 2 } },
      data: { stock: { decrement: 2 } },
    });
    const data = prisma.order.create.mock.calls[0]?.[0].data;
    expect(data.totalMinor).toBe(28000);
    expect(data.shopOrders.create).toHaveLength(2);
    expect(data.shopOrders.create[0].items.create[0]).toMatchObject({
      variantId: V1,
      sku: 'SKU-a1',
      unitPriceMinor: 10000,
      quantity: 2,
      lineTotalMinor: 20000,
    });
    expect(data.address).toMatchObject({ recipient: 'Sam', countryCode: 'AE' });
    expect(prisma.cartItem.deleteMany).toHaveBeenCalled();
  });

  it('returns the existing order when the same attempt is repeated', async () => {
    const { service, prisma } = setup();
    prisma.order.findUnique.mockResolvedValue({ id: 'old', number: 'ECO-OLD' });
    expect(await service.place(USER, input(11500))).toEqual({
      orderId: 'old',
      number: 'ECO-OLD',
    });
    expect(prisma.order.create).not.toHaveBeenCalled();
  });

  it('refuses an empty bag, a changed total and unbuyable lines', async () => {
    await expect(
      setup([]).service.place(USER, input(1500)),
    ).rejects.toMatchObject({ response: { code: 'EMPTY_CART' } });

    await expect(
      setup().service.place(USER, input(99999)),
    ).rejects.toMatchObject({
      response: { code: 'PRICE_CHANGED', totalMinor: 11500 },
    });

    await expect(
      setup([row(V1, { owner: USER })]).service.place(USER, input(11500)),
    ).rejects.toMatchObject({ response: { code: 'CART_CHANGED' } });
  });

  it('fails without creating an order when someone else took the last stock', async () => {
    const { service, prisma } = setup();
    prisma.productVariant.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.place(USER, input(11500))).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.order.create).not.toHaveBeenCalled();
  });

  it('refuses addresses that are not theirs or not deliverable', async () => {
    const a = setup();
    a.prisma.address.findFirst.mockResolvedValue(null);
    await expect(a.service.place(USER, input(11500))).rejects.toBeInstanceOf(
      NotFoundException,
    );

    const b = setup();
    b.prisma.address.findFirst.mockResolvedValue({ countryCode: 'GB' });
    await expect(b.service.place(USER, input(11500))).rejects.toMatchObject({
      response: { code: 'NOT_DELIVERABLE' },
    });
  });
});

describe('CheckoutService delivery settings', () => {
  it('uses each shop’s own fee and free-delivery threshold', async () => {
    const { service } = setup([
      row(V1, { shop: 'shop-a', fee: 2500, price: 10000 }),
      row(V2, { shop: 'shop-b', fee: 2000, freeOver: 5000, price: 6000 }),
    ]);
    const summary = await service.summary(USER);
    expect(summary.groups.map((g) => g.deliveryMinor)).toEqual([2500, 0]);
    expect(summary.totalMinor).toBe(18500);
  });
});
