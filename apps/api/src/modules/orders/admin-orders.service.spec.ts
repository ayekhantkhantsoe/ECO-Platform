import type { PrismaService } from '../../prisma/prisma.service.js';
import { AdminOrdersService } from './admin-orders.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

function setup() {
  const prisma = {
    order: {
      count: vi.fn().mockResolvedValue(60),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
    },
  };
  return {
    service: new AdminOrdersService(prisma as unknown as PrismaService),
    prisma,
  };
}

describe('AdminOrdersService.list', () => {
  it('searches order number, customer email and name, and filters by payment', async () => {
    const { service, prisma } = setup();
    await service.list({ q: ' mona ', payment: 'SUCCEEDED', page: 1 });
    expect(prisma.order.findMany.mock.calls[0]?.[0].where).toEqual({
      paymentStatus: 'SUCCEEDED',
      OR: [
        { number: { contains: 'mona', mode: 'insensitive' } },
        { user: { email: { contains: 'mona', mode: 'insensitive' } } },
        { user: { fullName: { contains: 'mona', mode: 'insensitive' } } },
      ],
    });
  });

  it('pages 25 at a time, newest first, and says if there is more', async () => {
    const { service, prisma } = setup();
    const page2 = await service.list({ page: 2 });
    const args = prisma.order.findMany.mock.calls[0]?.[0];
    expect(args.skip).toBe(25);
    expect(args.take).toBe(25);
    expect(args.orderBy).toEqual({ createdAt: 'desc' });
    expect(page2).toMatchObject({ total: 60, page: 2, hasMore: true });

    const page3 = await service.list({ page: 3 });
    expect(page3.hasMore).toBe(false);
  });
});

describe('AdminOrdersService.get', () => {
  it('is a 404 for an unknown order', async () => {
    const { service } = setup();
    await expect(service.get('x')).rejects.toMatchObject({ status: 404 });
  });
});
