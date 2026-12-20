import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ProductInput } from '@eco/shared';

import type { AuthUser } from '../../common/auth/auth-user.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { SellerProductsService } from './seller-products.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const CATEGORY = '11111111-1111-4111-8111-111111111111';
const VARIANT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VARIANT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const user: AuthUser = { id: 'u1', email: null, phone: null, role: 'SELLER' };

const input: ProductInput = {
  name: { en: 'Linen shirt', ar: '' },
  description: { en: 'Soft.' },
  categoryId: CATEGORY,
  brand: null,
  status: 'ACTIVE',
  variants: [
    { options: { Size: 'M' }, priceMinor: 12000, stock: 5 },
    { sku: 'LS-L', options: { Size: 'L' }, priceMinor: 9000, stock: 2 },
  ],
};

const productRow = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  slug: 'linen-shirt',
  name: { en: 'Linen shirt' },
  description: { en: 'Soft.' },
  categoryId: CATEGORY,
  brand: null,
  status: 'ACTIVE',
  priceFromMinor: 9000,
  images: [],
  variants: [
    {
      id: VARIANT_A,
      sku: 'LS-M',
      options: { Size: 'M' },
      priceMinor: 12000,
      compareAtMinor: null,
      stock: 5,
    },
    {
      id: VARIANT_B,
      sku: 'LS-L',
      options: { Size: 'L' },
      priceMinor: 9000,
      compareAtMinor: null,
      stock: 2,
    },
  ],
  ...over,
});

function setup(shop: unknown = { id: 'shop1', slug: 's', status: 'ACTIVE' }) {
  const tx = {
    $queryRaw: vi.fn(),
    product: {
      create: vi.fn().mockResolvedValue({ id: 'p1' }),
      update: vi.fn(),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    productVariant: {
      createMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi
        .fn()
        .mockResolvedValue([{ id: VARIANT_A }, { id: VARIANT_B }]),
      deleteMany: vi.fn(),
      aggregate: vi.fn().mockResolvedValue({ _min: { priceMinor: 9000 } }),
    },
    cartItem: { deleteMany: vi.fn() },
  };
  const prisma = {
    shop: { findUnique: vi.fn().mockResolvedValue(shop) },
    category: { count: vi.fn().mockResolvedValue(1) },
    product: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(productRow()),
    },
    $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  return {
    service: new SellerProductsService(prisma as unknown as PrismaService),
    prisma,
    tx,
  };
}

describe('seller product access', () => {
  it('needs an approved shop of your own', async () => {
    const none = setup(null);
    await expect(none.service.list(user)).rejects.toMatchObject({
      response: { code: 'NO_SHOP' },
    });
    const pending = setup({ id: 'shop1', slug: 's', status: 'PENDING' });
    await expect(pending.service.create(user, input)).rejects.toMatchObject({
      response: { code: 'SHOP_NOT_ACTIVE' },
    });
    expect(pending.tx.product.create).not.toHaveBeenCalled();
    await expect(none.service.get(user, 'p1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("404s a product that isn't in your shop", async () => {
    const { service, prisma } = setup();
    prisma.product.findFirst.mockResolvedValue(null);
    await expect(service.get(user, 'p1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.product.findFirst.mock.calls[0][0].where).toEqual({
      id: 'p1',
      shopId: 'shop1',
    });
  });
});

describe('SellerProductsService.create', () => {
  it('creates the product in your shop with its variants and the cheapest price', async () => {
    const { service, tx } = setup();
    const result = await service.create(user, input);

    const data = tx.product.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      slug: 'linen-shirt',
      shopId: 'shop1',
      categoryId: CATEGORY,
      status: 'ACTIVE',
      name: { en: 'Linen shirt' }, // the empty Arabic name is dropped
    });
    const variants = tx.productVariant.createMany.mock.calls[0][0].data;
    expect(variants).toHaveLength(2);
    expect(variants[0].sku).toMatch(/^ECO-[0-9A-F]{8}$/); // generated
    expect(variants[1].sku).toBe('LS-L');
    expect(variants[0].productId).toBe('p1');
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { priceFromMinor: 9000 },
    });
    expect(result.variants).toHaveLength(2);
  });

  it('refuses an unknown category', async () => {
    const { service, prisma } = setup();
    prisma.category.count.mockResolvedValue(0);
    await expect(service.create(user, input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('answers 409 SKU_TAKEN when a SKU is already used', async () => {
    const { service, tx } = setup();
    tx.productVariant.createMany.mockRejectedValue({ code: 'P2002' });
    await expect(service.create(user, input)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

describe('SellerProductsService.update', () => {
  const edited: ProductInput = {
    ...input,
    variants: [
      { id: VARIANT_A, options: { Size: 'M' }, priceMinor: 11000, stock: 9 },
      { options: { Size: 'XL' }, priceMinor: 13000, stock: 1 },
    ],
  };

  it('updates kept variants, adds new ones and removes the rest with their bag lines', async () => {
    const { service, tx } = setup();
    await service.update(user, 'p1', edited);

    expect(tx.productVariant.update).toHaveBeenCalledTimes(1);
    expect(tx.productVariant.update.mock.calls[0][0]).toMatchObject({
      where: { id: VARIANT_A },
      data: { priceMinor: 11000, stock: 9 },
    });
    expect(tx.productVariant.create).toHaveBeenCalledTimes(1);
    expect(tx.cartItem.deleteMany).toHaveBeenCalledWith({
      where: { variantId: { in: [VARIANT_B] } },
    });
    expect(tx.productVariant.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [VARIANT_B] } },
    });
  });

  it("refuses a variant id that isn't this product's", async () => {
    const { service, tx } = setup();
    const foreign = {
      ...input,
      variants: [
        {
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          options: {},
          priceMinor: 100,
          stock: 1,
        },
      ],
    };
    await expect(service.update(user, 'p1', foreign)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(tx.productVariant.deleteMany).not.toHaveBeenCalled();
  });
});

describe('SellerProductsService.list', () => {
  it('summarises each product', async () => {
    const { service, prisma } = setup();
    prisma.product.findMany.mockResolvedValue([
      productRow({
        images: [{ url: 'https://cdn/a.jpg' }, { url: 'https://cdn/b.jpg' }],
      }),
    ]);
    const [row] = await service.list(user);
    expect(row).toMatchObject({
      id: 'p1',
      variantCount: 2,
      stockTotal: 7,
      imageCount: 2,
      cover: 'https://cdn/a.jpg',
    });
    expect(prisma.product.findMany.mock.calls[0][0].where).toEqual({
      shopId: 'shop1',
    });
  });
});
