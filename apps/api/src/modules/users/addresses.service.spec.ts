import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import type { PrismaService } from '../../prisma/prisma.service.js';
import { AddressesService } from './addresses.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const USER = '7f1d2c3b-0000-4000-8000-000000000001';
const ID = '7f1d2c3b-0000-4000-8000-0000000000aa';

const uae = {
  countryCode: 'AE',
  recipient: 'Lina Haddad',
  phone: '050 123 4567',
  region: 'Dubai',
  area: 'Dubai Marina',
  line1: 'Al Marsa Street, Marina Heights Tower',
  line2: 'Apt 1804',
  label: 'Home',
};

function setup() {
  const address = {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
    create: vi.fn(({ data }) => ({ id: ID, ...data })),
    update: vi.fn(({ data }) => ({ id: ID, ...data })),
    updateMany: vi.fn(),
    delete: vi.fn(),
  };
  const prisma = {
    address,
    $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn({ address })),
  };
  return {
    service: new AddressesService(prisma as unknown as PrismaService),
    address,
  };
}

describe('AddressesService', () => {
  it('makes the first address the default and stores the phone in E.164', async () => {
    const { service, address } = setup();
    address.count.mockResolvedValue(0);

    await service.create(USER, uae);

    const data = address.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      userId: USER,
      isDefault: true,
      phone: '+971501234567',
      postalCode: null,
    });
    expect(address.updateMany).toHaveBeenCalledWith({
      where: { userId: USER, isDefault: true },
      data: { isDefault: false },
    });
  });

  it('keeps the existing default when a later address is not marked default', async () => {
    const { service, address } = setup();
    address.count.mockResolvedValue(2);

    await service.create(USER, uae);

    expect(address.create.mock.calls[0][0].data.isDefault).toBe(false);
    expect(address.updateMany).not.toHaveBeenCalled();
  });

  it('refuses an 11th address', async () => {
    const { service, address } = setup();
    address.count.mockResolvedValue(10);
    await expect(service.create(USER, uae)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(address.create).not.toHaveBeenCalled();
  });

  it('returns field issues for an invalid address', async () => {
    const { service } = setup();
    const error = await service
      .create(USER, { ...uae, area: '', phone: '12' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toEqual({
      code: 'ADDRESS_INVALID',
      issues: [
        { field: 'area', code: 'required' },
        { field: 'phone', code: 'invalid' },
      ],
    });
  });

  it("treats another user's address as not found", async () => {
    const { service, address } = setup();
    address.findFirst.mockResolvedValue(null);
    await expect(service.update(USER, ID, uae)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(address.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ID, userId: USER } }),
    );
  });

  it('never removes the default flag through an edit', async () => {
    const { service, address } = setup();
    address.findFirst.mockResolvedValue({ id: ID, isDefault: true });
    await service.update(USER, ID, { ...uae, isDefault: false });
    expect(address.update.mock.calls[0][0].data.isDefault).toBe(true);
  });

  it('hands the default to the newest remaining address on delete', async () => {
    const { service, address } = setup();
    address.findFirst
      .mockResolvedValueOnce({ id: ID, isDefault: true })
      .mockResolvedValueOnce({ id: 'next' });

    await service.remove(USER, ID);

    expect(address.delete).toHaveBeenCalledWith({ where: { id: ID } });
    expect(address.update).toHaveBeenCalledWith({
      where: { id: 'next' },
      data: { isDefault: true },
    });
  });
});
