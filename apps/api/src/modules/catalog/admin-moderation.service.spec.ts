import { ConflictException, NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../../prisma/prisma.service.js';
import { AdminModerationService } from './admin-moderation.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const ID = '7f1d2c3b-0000-4000-8000-0000000000b1';

function setup() {
  const product = {
    findMany: vi.fn().mockResolvedValue([]),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const shop = {
    findMany: vi.fn().mockResolvedValue([]),
    findUnique: vi.fn(),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const service = new AdminModerationService({
    product,
    shop,
  } as unknown as PrismaService);
  return { service, product, shop };
}

describe('AdminModerationService products', () => {
  it('hides with a reason and restores', async () => {
    const { service, product } = setup();
    await service.hideProduct(ID, 'Counterfeit');
    expect(product.updateMany).toHaveBeenLastCalledWith({
      where: { id: ID },
      data: { hiddenAt: expect.any(Date), hiddenReason: 'Counterfeit' },
    });
    await service.restoreProduct(ID);
    expect(product.updateMany).toHaveBeenLastCalledWith({
      where: { id: ID },
      data: { hiddenAt: null, hiddenReason: null },
    });
  });

  it('answers 404 for an unknown product', async () => {
    const { service, product } = setup();
    product.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.hideProduct(ID, 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists with search and the hidden filter', async () => {
    const { service, product } = setup();
    product.findMany.mockResolvedValue([
      {
        id: ID,
        slug: 'shirt',
        name: { en: 'Shirt' },
        status: 'ACTIVE',
        priceFromMinor: 1000,
        images: [{ url: 'https://img/1.jpg' }],
        shop: { id: 's', name: 'Casa', status: 'ACTIVE' },
        hiddenAt: new Date('2026-12-20T00:00:00Z'),
        hiddenReason: 'Fake',
      },
    ]);
    const rows = await service.products({ q: ' casa ', hidden: true });
    const args = product.findMany.mock.calls[0]?.[0];
    expect(args.where.hiddenAt).toEqual({ not: null });
    expect(args.where.OR).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      cover: 'https://img/1.jpg',
      hiddenAt: '2026-12-20T00:00:00.000Z',
      hiddenReason: 'Fake',
    });
  });
});

describe('AdminModerationService shops', () => {
  it('suspends only an active shop', async () => {
    const { service, shop } = setup();
    await service.suspendShop(ID, 'Fraud report');
    expect(shop.updateMany).toHaveBeenCalledWith({
      where: { id: ID, status: 'ACTIVE' },
      data: { status: 'SUSPENDED', suspendedReason: 'Fraud report' },
    });
  });

  it('reactivates only a suspended shop and clears the reason', async () => {
    const { service, shop } = setup();
    await service.reactivateShop(ID);
    expect(shop.updateMany).toHaveBeenCalledWith({
      where: { id: ID, status: 'SUSPENDED' },
      data: { status: 'ACTIVE', suspendedReason: null },
    });
  });

  it('says 409 for a shop in the wrong state and 404 for an unknown one', async () => {
    const { service, shop } = setup();
    shop.updateMany.mockResolvedValue({ count: 0 });
    shop.findUnique.mockResolvedValue({ status: 'PENDING' });
    await expect(service.suspendShop(ID, 'x')).rejects.toBeInstanceOf(
      ConflictException,
    );
    shop.findUnique.mockResolvedValue(null);
    await expect(service.reactivateShop(ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
