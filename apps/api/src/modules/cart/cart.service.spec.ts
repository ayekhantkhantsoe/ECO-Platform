import { ConflictException } from '@nestjs/common';

import type { PrismaService } from '../../prisma/prisma.service.js';
import { CartService, dedupe } from './cart.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const USER = '7f1d2c3b-0000-4000-8000-000000000001';
const V1 = '7f1d2c3b-0000-4000-8000-0000000000a1';
const V2 = '7f1d2c3b-0000-4000-8000-0000000000a2';
const V3 = '7f1d2c3b-0000-4000-8000-0000000000a3';

const SHOP_A = { id: 'shop-a', slug: 'eco-studio', name: 'ECO Studio' };
const SHOP_B = { id: 'shop-b', slug: 'casa-lino', name: 'Casa Lino' };

function variantRow(id: string, over: Record<string, unknown> = {}) {
  const {
    status = 'ACTIVE',
    shop = SHOP_A,
    shopStatus = 'ACTIVE',
    ...rest
  } = over;
  return {
    id,
    options: { color: 'Sand', size: 'M' },
    priceMinor: 18900,
    currency: 'AED',
    stock: 10,
    product: {
      slug: 'linen-shirt',
      name: { en: 'Linen shirt' },
      brand: 'ECO Studio',
      images: [{ url: 'https://img/1.jpg' }],
      status,
      shop: { ...(shop as typeof SHOP_A), status: shopStatus },
    },
    ...rest,
  };
}

function setup() {
  const productVariant = {
    findMany: vi.fn().mockResolvedValue([]),
    findUnique: vi.fn(),
  };
  const cartItem = {
    findUnique: vi.fn(),
    findMany: vi.fn().mockResolvedValue([]),
    count: vi.fn().mockResolvedValue(0),
    upsert: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  };
  const cart = {
    upsert: vi.fn().mockResolvedValue({ id: 'cart1' }),
    findUnique: vi.fn().mockResolvedValue({ items: [] }),
  };
  const prisma = {
    productVariant,
    cartItem,
    cart,
    $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn({ cartItem })),
  };
  return {
    service: new CartService(prisma as unknown as PrismaService),
    productVariant,
    cartItem,
    cart,
  };
}

describe('CartService.view (via quote)', () => {
  it('prices lines, counts VAT and flags changes without hiding lines', async () => {
    const { service, productVariant } = setup();
    productVariant.findMany.mockResolvedValue([
      variantRow(V1),
      variantRow(V2, { stock: 1, priceMinor: 16500 }),
      variantRow(V3, { stock: 0 }),
    ]);

    const view = await service.quote([
      { variantId: V1, quantity: 2, addedPriceMinor: 19900 },
      { variantId: V2, quantity: 3 },
      { variantId: V3, quantity: 1 },
    ]);

    expect(view.lines.map((l) => l.issue)).toEqual([
      null,
      'QUANTITY_REDUCED',
      'OUT_OF_STOCK',
    ]);
    expect(view.lines[0].previousPrice).toEqual({
      amountMinor: 19900,
      currency: 'AED',
    });
    expect(view.lines[1]).toMatchObject({ maxQuantity: 1, fewLeft: 1 });
    // 2 × 189.00 + 1 × 165.00 (only 1 left); the sold-out line is not counted.
    expect(view.subtotal).toEqual({ amountMinor: 54300, currency: 'AED' });
    expect(view.itemCount).toBe(3);
    // 543.00 × 5 / 105 = 25.857… → 25.86
    expect(view.vatIncluded.amountMinor).toBe(2586);
  });

  it('keeps unknown and archived products visible as unavailable', async () => {
    const { service, productVariant } = setup();
    productVariant.findMany.mockResolvedValue([
      variantRow(V2, { status: 'ARCHIVED' }),
    ]);

    const view = await service.quote([
      { variantId: V1, quantity: 1 },
      { variantId: V2, quantity: 1 },
    ]);

    expect(view.lines.map((l) => l.issue)).toEqual([
      'UNAVAILABLE',
      'UNAVAILABLE',
    ]);
    expect(view.subtotal.amountMinor).toBe(0);
  });

  it('treats products of a shop that is not active as unavailable (D01a)', async () => {
    const { service, productVariant } = setup();
    productVariant.findMany.mockResolvedValue([
      variantRow(V1, { shopStatus: 'SUSPENDED' }),
    ]);
    const view = await service.quote([{ variantId: V1, quantity: 1 }]);
    expect(view.lines[0].issue).toBe('UNAVAILABLE');
    expect(view.lines[0].product?.shop).toEqual(SHOP_A);
    expect(view.subtotal.amountMinor).toBe(0);
  });

  it('groups active lines by shop in bag order, without saved lines', async () => {
    const { service, productVariant } = setup();
    productVariant.findMany.mockResolvedValue([
      variantRow(V1),
      variantRow(V2, { shop: SHOP_B, priceMinor: 16500 }),
      variantRow(V3, { stock: 0 }),
    ]);
    const view = await service.quote([
      { variantId: V2, quantity: 2 },
      { variantId: V1, quantity: 1 },
      { variantId: V3, quantity: 1 },
    ]);
    expect(view.groups).toEqual([
      {
        shop: SHOP_B,
        variantIds: [V2],
        itemCount: 2,
        subtotal: { amountMinor: 33000, currency: 'AED' },
      },
      {
        // The sold-out line stays in its shop's group but adds nothing.
        shop: SHOP_A,
        variantIds: [V1, V3],
        itemCount: 1,
        subtotal: { amountMinor: 18900, currency: 'AED' },
      },
    ]);
    // Group subtotals add up to the bag subtotal.
    expect(view.subtotal.amountMinor).toBe(33000 + 18900);
  });

  it('leaves saved-for-later lines out of the subtotal', async () => {
    const { service, productVariant } = setup();
    productVariant.findMany.mockResolvedValue([variantRow(V1)]);
    const view = await service.quote([
      { variantId: V1, quantity: 1, savedForLater: true },
    ]);
    expect(view.itemCount).toBe(0);
    expect(view.subtotal.amountMinor).toBe(0);
  });
});

describe('CartService.add', () => {
  it('adds to an existing line up to the stock and records the price', async () => {
    const { service, productVariant, cartItem } = setup();
    productVariant.findUnique.mockResolvedValue({
      stock: 3,
      priceMinor: 18900,
      product: { status: 'ACTIVE', shop: { status: 'ACTIVE' } },
    });
    cartItem.findUnique.mockResolvedValue({
      quantity: 2,
      savedForLater: false,
    });

    await service.add(USER, V1, 2);

    expect(cartItem.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { quantity: 3, savedForLater: false },
        create: expect.objectContaining({ addedPriceMinor: 18900 }),
      }),
    );
  });

  it('refuses sold-out or inactive variants', async () => {
    const { service, productVariant } = setup();
    productVariant.findUnique.mockResolvedValue({
      stock: 0,
      priceMinor: 100,
      product: { status: 'ACTIVE', shop: { status: 'ACTIVE' } },
    });
    await expect(service.add(USER, V1, 1)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('refuses a product staff have hidden', async () => {
    const { service, productVariant } = setup();
    productVariant.findUnique.mockResolvedValue({
      stock: 5,
      priceMinor: 100,
      product: {
        status: 'ACTIVE',
        hiddenAt: new Date(),
        shop: { status: 'ACTIVE' },
      },
    });
    await expect(service.add(USER, V1, 1)).rejects.toMatchObject({
      response: { code: 'VARIANT_UNAVAILABLE' },
    });
  });

  it('refuses a seller buying from their own shop', async () => {
    const { service, productVariant, cartItem } = setup();
    const row = variantRow(V1);
    row.product.shop = { ...row.product.shop, ownerId: USER } as never;
    productVariant.findUnique.mockResolvedValue(row);
    await expect(service.add(USER, V1, 1)).rejects.toMatchObject({
      response: { code: 'OWN_PRODUCT' },
    });
    expect(cartItem.upsert).not.toHaveBeenCalled();
  });

  it('refuses a new line when the bag is full', async () => {
    const { service, productVariant, cartItem } = setup();
    productVariant.findUnique.mockResolvedValue({
      stock: 5,
      priceMinor: 100,
      product: { status: 'ACTIVE', shop: { status: 'ACTIVE' } },
    });
    cartItem.findUnique.mockResolvedValue(null);
    cartItem.count.mockResolvedValue(50);
    await expect(service.add(USER, V1, 1)).rejects.toMatchObject({
      response: { code: 'CART_FULL', max: 50 },
    });
  });
});

describe('CartService.update', () => {
  it('refuses more than the stock', async () => {
    const { service, cartItem } = setup();
    cartItem.findUnique.mockResolvedValue({ id: 'i1', variant: { stock: 2 } });
    await expect(
      service.update(USER, V1, { quantity: 3 }),
    ).rejects.toMatchObject({
      response: { code: 'NOT_ENOUGH_STOCK', available: 2 },
    });
    expect(cartItem.update).not.toHaveBeenCalled();
  });
});

describe('CartService.merge', () => {
  it('combines duplicates, adds new lines and skips unavailable ones (A9)', async () => {
    const { service, productVariant, cartItem } = setup();
    productVariant.findMany.mockResolvedValueOnce([
      {
        id: V1,
        stock: 10,
        priceMinor: 18900,
        product: { status: 'ACTIVE', shop: { status: 'ACTIVE' } },
      },
      {
        id: V2,
        stock: 10,
        priceMinor: 16500,
        product: { status: 'ACTIVE', shop: { status: 'ACTIVE' } },
      },
      {
        id: V3,
        stock: 0,
        priceMinor: 9500,
        product: { status: 'ACTIVE', shop: { status: 'ACTIVE' } },
      },
    ]);
    cartItem.findMany.mockResolvedValueOnce([
      { id: 'i1', variantId: V1, quantity: 1, savedForLater: false },
    ]);

    const { merge } = await service.merge(USER, [
      { variantId: V1, quantity: 1 },
      { variantId: V2, quantity: 1, addedPriceMinor: 17000 },
      { variantId: V3, quantity: 1 },
    ]);

    expect(merge.lines).toEqual([
      { variantId: V1, outcome: 'COMBINED', quantity: 2 },
      { variantId: V2, outcome: 'ADDED', quantity: 1 },
      { variantId: V3, outcome: 'UNAVAILABLE', quantity: 0 },
    ]);
    expect(cartItem.update).toHaveBeenCalledWith({
      where: { id: 'i1' },
      data: { quantity: 2, savedForLater: false },
    });
    expect(cartItem.create.mock.calls[0][0].data).toMatchObject({
      variantId: V2,
      addedPriceMinor: 17000,
    });
  });

  it('reports LIMITED when the combined quantity passes the line limit', async () => {
    const { service, productVariant, cartItem } = setup();
    productVariant.findMany.mockResolvedValueOnce([
      {
        id: V1,
        stock: 4,
        priceMinor: 100,
        product: { status: 'ACTIVE', shop: { status: 'ACTIVE' } },
      },
    ]);
    cartItem.findMany.mockResolvedValueOnce([
      { id: 'i1', variantId: V1, quantity: 3, savedForLater: false },
    ]);
    const { merge } = await service.merge(USER, [
      { variantId: V1, quantity: 2 },
    ]);
    expect(merge.lines).toEqual([
      { variantId: V1, outcome: 'LIMITED', quantity: 4 },
    ]);
  });
});

describe('dedupe', () => {
  it('joins the same variant and caps the quantity', () => {
    expect(
      dedupe([
        { variantId: V1, quantity: 6 },
        { variantId: V1, quantity: 6, savedForLater: true },
      ]),
    ).toEqual([{ variantId: V1, quantity: 10, savedForLater: false }]);
  });
});
