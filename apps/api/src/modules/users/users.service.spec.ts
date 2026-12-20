import { ConflictException } from '@nestjs/common';

import type { PrismaService } from '../../prisma/prisma.service.js';
import {
  normalizeEmail,
  normalizePhone,
  UsersService,
} from './users.service.js';

// The generated Prisma client is not needed for these unit tests.
vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

function setup() {
  const user = {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  };
  const service = new UsersService({ user } as unknown as PrismaService);
  return { service, user };
}

const ID = '7f1d2c3b-0000-4000-8000-000000000001';

describe('UsersService.resolveFromClaims', () => {
  it('creates the user on first sign-in with metadata from sign-up', async () => {
    const { service, user } = setup();
    user.findUnique.mockResolvedValue(null);
    user.create.mockImplementation(({ data }) => ({
      id: data.id,
      email: data.email,
      phone: data.phone,
      role: 'CUSTOMER',
    }));

    const result = await service.resolveFromClaims({
      sub: ID,
      email: ' Lina@Example.com ',
      user_metadata: {
        full_name: '  Lina Haddad ',
        marketing_opt_in: true,
        locale: 'ar',
      },
    });

    expect(user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          id: ID,
          email: 'lina@example.com',
          phone: null,
          fullName: 'Lina Haddad',
          locale: 'ar',
          marketingOptIn: true,
        },
      }),
    );
    expect(result).toEqual({
      id: ID,
      email: 'lina@example.com',
      phone: null,
      role: 'CUSTOMER',
    });
  });

  it('ignores unknown locales and non-true opt-in values', async () => {
    const { service, user } = setup();
    user.findUnique.mockResolvedValue(null);
    user.create.mockResolvedValue({});

    await service.resolveFromClaims({
      sub: ID,
      phone: '971501234567',
      user_metadata: { locale: 'xx', marketing_opt_in: 'yes' },
    });

    expect(user.create.mock.calls[0][0].data).toMatchObject({
      phone: '+971501234567',
      locale: undefined,
      marketingOptIn: false,
      fullName: null,
    });
  });

  it('returns the stored role and does not write when nothing changed', async () => {
    const { service, user } = setup();
    const row = { id: ID, email: 'a@b.co', phone: null, role: 'ADMIN' };
    user.findUnique.mockResolvedValue(row);

    await expect(
      service.resolveFromClaims({ sub: ID, email: 'a@b.co' }),
    ).resolves.toEqual(row);
    expect(user.update).not.toHaveBeenCalled();
    expect(user.create).not.toHaveBeenCalled();
  });

  it('keeps email in step when it changed in Supabase', async () => {
    const { service, user } = setup();
    user.findUnique.mockResolvedValue({
      id: ID,
      email: 'old@b.co',
      phone: null,
      role: 'CUSTOMER',
    });
    user.update.mockResolvedValue({});

    await service.resolveFromClaims({ sub: ID, email: 'new@b.co' });

    expect(user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { email: 'new@b.co', phone: null } }),
    );
  });

  it('recovers when two first requests race to create the row', async () => {
    const { service, user } = setup();
    const row = { id: ID, email: 'a@b.co', phone: null, role: 'CUSTOMER' };
    user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(row);
    user.create.mockRejectedValueOnce({ code: 'P2002' });

    await expect(
      service.resolveFromClaims({ sub: ID, email: 'a@b.co' }),
    ).resolves.toEqual(row);
  });

  it('refuses when the email belongs to a different user row', async () => {
    const { service, user } = setup();
    user.findUnique.mockResolvedValue(null);
    user.create.mockRejectedValueOnce({ code: 'P2002' });

    await expect(
      service.resolveFromClaims({ sub: ID, email: 'a@b.co' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('normalizers', () => {
  it('normalizes email', () => {
    expect(normalizeEmail(' A@B.CO ')).toBe('a@b.co');
    expect(normalizeEmail('')).toBeNull();
    expect(normalizeEmail(undefined)).toBeNull();
  });

  it('normalizes phone to E.164', () => {
    expect(normalizePhone('971501234567')).toBe('+971501234567');
    expect(normalizePhone('+971 50 123 4567')).toBe('+971501234567');
    expect(normalizePhone('')).toBeNull();
  });
});
