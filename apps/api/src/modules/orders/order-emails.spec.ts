import type { ConfigService } from '@nestjs/config';

import type { PrismaService } from '../../prisma/prisma.service.js';
import type { EmailService } from '../notifications/email.service.js';
import { OrderEmails } from './order-emails.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const order = (overrides: Record<string, unknown> = {}) => ({
  id: 'o1',
  number: 'ECO-1',
  currency: 'AED',
  subtotalMinor: 10000,
  deliveryMinor: 3000,
  totalMinor: 13000,
  vatMinor: 619,
  address: {
    countryCode: 'AE',
    recipient: 'Mona',
    phone: '+971501234567',
    emirate: 'Dubai',
  },
  user: { email: 'mona@example.com', fullName: 'Mona', locale: 'en' },
  shopOrders: [
    {
      subtotalMinor: 5000,
      deliveryMinor: 1500,
      totalMinor: 6500,
      shop: {
        name: 'Casa Lino',
        owner: { email: 'lino@example.com', locale: 'ar' },
      },
      items: [
        {
          name: { en: 'Shirt' },
          options: {},
          quantity: 1,
          lineTotalMinor: 5000,
        },
      ],
    },
    {
      subtotalMinor: 5000,
      deliveryMinor: 1500,
      totalMinor: 6500,
      shop: { name: 'ECO House', owner: null },
      items: [
        { name: { en: 'Mug' }, options: {}, quantity: 1, lineTotalMinor: 5000 },
      ],
    },
  ],
  ...overrides,
});

function setup(found: unknown) {
  const prisma = {
    order: { findUnique: vi.fn().mockResolvedValue(found) },
    shopOrder: { findUnique: vi.fn() },
  };
  const email = { send: vi.fn().mockResolvedValue(undefined) };
  const config = { get: () => 'https://eco.test' };
  const emails = new OrderEmails(
    prisma as unknown as PrismaService,
    email as unknown as EmailService,
    config as unknown as ConfigService<never, true>,
  );
  return { emails, prisma, email };
}

describe('OrderEmails.orderPaid', () => {
  it('writes to the customer and to each shop that has an owner', async () => {
    const { emails, email } = setup(order());
    await emails.orderPaid('o1');
    const to = email.send.mock.calls.map((c) => c[0].to).sort();
    expect(to).toEqual(['lino@example.com', 'mona@example.com']);
  });

  it("uses each reader's language and links into the web app", async () => {
    const { emails, email } = setup(order());
    await emails.orderPaid('o1');
    const customer = email.send.mock.calls.find(
      (c) => c[0].to === 'mona@example.com',
    )![0];
    const seller = email.send.mock.calls.find(
      (c) => c[0].to === 'lino@example.com',
    )![0];
    expect(customer.text).toContain('https://eco.test/en/account/orders/o1');
    expect(seller.text).toContain('https://eco.test/ar/account/shop/orders');
    expect(seller.subject).toMatch(/[\u0600-\u06FF]/);
  });

  it('skips a customer without an email (phone sign-in)', async () => {
    const { emails, email } = setup(
      order({ user: { email: null, fullName: null, locale: 'en' } }),
    );
    await emails.orderPaid('o1');
    expect(email.send.mock.calls.map((c) => c[0].to)).toEqual([
      'lino@example.com',
    ]);
  });

  it('never throws, even when the provider or the database fails', async () => {
    const { emails, email, prisma } = setup(order());
    email.send.mockRejectedValue(new Error('provider down'));
    await expect(emails.orderPaid('o1')).resolves.toBeUndefined();

    prisma.order.findUnique.mockRejectedValue(new Error('db down'));
    await expect(emails.orderPaid('o1')).resolves.toBeUndefined();
  });

  it('does nothing for an order that does not exist', async () => {
    const { emails, email } = setup(null);
    await emails.orderPaid('missing');
    expect(email.send).not.toHaveBeenCalled();
  });
});

describe('OrderEmails.shopOrderMoved', () => {
  const found = {
    shop: { name: 'Casa Lino' },
    order: {
      id: 'o1',
      number: 'ECO-1',
      user: { email: 'mona@example.com', fullName: 'Mona', locale: 'en' },
    },
  };

  it('tells the customer about shipped and delivered only', async () => {
    const { emails, prisma, email } = setup(null);
    prisma.shopOrder.findUnique.mockResolvedValue(found);
    await emails.shopOrderMoved('s1', 'PACKING');
    expect(email.send).not.toHaveBeenCalled();
    await emails.shopOrderMoved('s1', 'SHIPPED');
    expect(email.send).toHaveBeenCalledTimes(1);
    expect(email.send.mock.calls[0]?.[0].to).toBe('mona@example.com');
  });

  it('never throws', async () => {
    const { emails, prisma } = setup(null);
    prisma.shopOrder.findUnique.mockRejectedValue(new Error('db down'));
    await expect(
      emails.shopOrderMoved('s1', 'SHIPPED'),
    ).resolves.toBeUndefined();
  });
});
