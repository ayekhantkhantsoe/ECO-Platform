import { ConflictException, NotFoundException } from '@nestjs/common';
import type { SellerApplicationInput } from '@eco/shared';

import type { AuthUser } from '../../common/auth/auth-user.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { SellerService, slugify } from './seller.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const CATEGORY = '11111111-1111-4111-8111-111111111111';
const user: AuthUser = {
  id: 'u1',
  email: null,
  phone: null,
  role: 'CUSTOMER',
};
const staff: AuthUser = { ...user, id: 's1', role: 'STAFF' };

const input: SellerApplicationInput = {
  shopName: 'Casa Lino',
  businessType: 'COMPANY',
  phone: '+971501234567',
  licenseNumber: 'DED-123',
  categoryIds: [CATEGORY],
  samples: [{ name: 'A' + '1', priceAed: 10 }, { name: 'B2' }, { name: 'C3' }],
  acceptedTerms: true,
};

const row = (over: Record<string, unknown> = {}) => ({
  id: 'app1',
  userId: 'u1',
  shopId: 'shop1',
  status: 'PENDING',
  phone: input.phone,
  licenseNumber: input.licenseNumber,
  categoryIds: [CATEGORY],
  samples: input.samples,
  rejectionReason: null,
  createdAt: new Date('2026-12-19T10:00:00Z'),
  shop: {
    id: 'shop1',
    slug: 'casa-lino',
    name: 'Casa Lino',
    businessType: 'COMPANY',
  },
  ...over,
});

function setup() {
  const tx = {
    $queryRaw: vi.fn(),
    sellerApplication: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(async () => row()),
      update: vi.fn().mockImplementation(async () => row()),
    },
    shop: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'shop1' }),
      update: vi.fn(),
    },
    user: { updateMany: vi.fn() },
  };
  const prisma = {
    ...tx,
    category: { count: vi.fn().mockResolvedValue(1), findMany: vi.fn() },
    $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  return {
    service: new SellerService(prisma as unknown as PrismaService),
    tx,
    prisma,
  };
}

describe('SellerService.apply', () => {
  it('creates a pending shop owned by the applicant, plus the application', async () => {
    const { service, tx } = setup();
    const view = await service.apply(user, input);

    expect(tx.shop.create).toHaveBeenCalledWith({
      data: {
        name: 'Casa Lino',
        businessType: 'COMPANY',
        slug: 'casa-lino',
        status: 'PENDING',
        ownerId: 'u1',
      },
    });
    expect(tx.sellerApplication.create.mock.calls[0][0].data).toMatchObject({
      userId: 'u1',
      shopId: 'shop1',
      categoryIds: [CATEGORY],
    });
    expect(view).toMatchObject({
      status: 'PENDING',
      shop: { slug: 'casa-lino' },
    });
  });

  it('adds a suffix when the shop slug is taken', async () => {
    const { service, tx } = setup();
    tx.shop.findUnique
      .mockResolvedValueOnce({ id: 'other' })
      .mockResolvedValueOnce(null);
    await service.apply(user, input);
    expect(tx.shop.create.mock.calls[0][0].data.slug).toMatch(
      /^casa-lino-[0-9a-f]{4}$/,
    );
  });

  it('refuses an unknown category', async () => {
    const { service, prisma } = setup();
    prisma.category.count.mockResolvedValue(0);
    await expect(service.apply(user, input)).rejects.toMatchObject({
      response: { code: 'INVALID_CATEGORY' },
    });
  });

  it('refuses a second application while one is pending or approved', async () => {
    for (const status of ['PENDING', 'APPROVED']) {
      const { service, tx } = setup();
      tx.sellerApplication.findUnique.mockResolvedValue(row({ status }));
      await expect(service.apply(user, input)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.shop.create).not.toHaveBeenCalled();
    }
  });

  it('lets a rejected applicant resubmit, reusing the same shop', async () => {
    const { service, tx } = setup();
    tx.sellerApplication.findUnique.mockResolvedValue(
      row({ status: 'REJECTED', rejectionReason: 'no licence' }),
    );
    await service.apply(user, input);

    expect(tx.shop.create).not.toHaveBeenCalled();
    expect(tx.shop.update).toHaveBeenCalledWith({
      where: { id: 'shop1' },
      data: { name: 'Casa Lino', businessType: 'COMPANY', status: 'PENDING' },
    });
    expect(tx.sellerApplication.update.mock.calls[0][0].data).toMatchObject({
      status: 'PENDING',
      rejectionReason: null,
    });
  });

  it('answers 409 when the user already owns a hand-made shop', async () => {
    const { service, tx } = setup();
    tx.shop.create.mockRejectedValue({ code: 'P2002' });
    await expect(service.apply(user, input)).rejects.toMatchObject({
      response: { code: 'APPLICATION_EXISTS' },
    });
  });
});

describe('SellerService decisions', () => {
  it('approve activates the shop with the approved categories and makes a customer a seller', async () => {
    const { service, tx } = setup();
    tx.sellerApplication.findUnique.mockResolvedValue(row());
    tx.sellerApplication.update.mockResolvedValue(row({ status: 'APPROVED' }));

    const view = await service.approve(staff, 'app1');

    expect(tx.shop.update).toHaveBeenCalledWith({
      where: { id: 'shop1' },
      data: { status: 'ACTIVE', allowedCategoryIds: [CATEGORY] },
    });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', role: 'CUSTOMER' },
      data: { role: 'SELLER' },
    });
    expect(tx.sellerApplication.update.mock.calls[0][0].data).toMatchObject({
      status: 'APPROVED',
      reviewedById: 's1',
    });
    expect(view.status).toBe('APPROVED');
  });

  it('reject closes the shop and records the reason', async () => {
    const { service, tx } = setup();
    tx.sellerApplication.findUnique.mockResolvedValue(row());
    tx.sellerApplication.update.mockResolvedValue(
      row({ status: 'REJECTED', rejectionReason: 'No licence' }),
    );

    const view = await service.reject(staff, 'app1', 'No licence');

    expect(tx.shop.update).toHaveBeenCalledWith({
      where: { id: 'shop1' },
      data: { status: 'CLOSED' },
    });
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(view.rejectionReason).toBe('No licence');
  });

  it('refuses to decide twice, and 404s an unknown application', async () => {
    const { service, tx } = setup();
    tx.sellerApplication.findUnique.mockResolvedValue(
      row({ status: 'APPROVED' }),
    );
    await expect(service.approve(staff, 'app1')).rejects.toMatchObject({
      response: { code: 'ALREADY_DECIDED' },
    });
    expect(tx.shop.update).not.toHaveBeenCalled();

    tx.sellerApplication.findUnique.mockResolvedValue(null);
    await expect(service.reject(staff, 'nope', 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('slugify', () => {
  it('makes URL-safe names', () => {
    expect(slugify('Casa Lino')).toBe('casa-lino');
    expect(slugify('  Café & Co. ')).toBe('cafe-co');
    expect(slugify('متجر')).toBe('');
  });
});
