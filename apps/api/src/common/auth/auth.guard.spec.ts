import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { jwtVerify } from 'jose';

import type { UsersService } from '../../modules/users/users.service.js';
import type { AuthUser } from './auth-user.js';
import { AuthGuard } from './auth.guard.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));
vi.mock('jose', () => ({
  createRemoteJWKSet: vi.fn(() => 'jwks'),
  jwtVerify: vi.fn(),
}));

const customer: AuthUser = {
  id: 'u1',
  email: 'a@b.co',
  phone: null,
  role: 'CUSTOMER',
};

function setup(meta: { isPublic?: boolean; roles?: string[] } = {}) {
  const reflector = {
    getAllAndOverride: vi.fn((key: string) =>
      key === IS_PUBLIC_KEY
        ? meta.isPublic
        : key === ROLES_KEY
          ? meta.roles
          : undefined,
    ),
  } as unknown as Reflector;
  const users = {
    resolveFromClaims: vi.fn().mockResolvedValue(customer),
  };
  const guard = new AuthGuard(
    reflector,
    users as unknown as UsersService,
    new ConfigService({ SUPABASE_URL: 'https://ref.supabase.co' }) as never,
  );
  return { guard, users };
}

function context(authorization?: string) {
  const request: {
    headers: Record<string, string | undefined>;
    user?: AuthUser;
  } = { headers: { authorization } };
  const ctx = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { ctx, request };
}

describe('AuthGuard', () => {
  beforeEach(() => vi.mocked(jwtVerify).mockReset());

  it('rejects a private route without a token', async () => {
    const { guard } = setup();
    await expect(guard.canActivate(context().ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an invalid token', async () => {
    const { guard } = setup();
    vi.mocked(jwtVerify).mockRejectedValueOnce(new Error('bad signature'));
    await expect(
      guard.canActivate(context('Bearer bad').ctx),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('verifies issuer and audience, then loads the user from the database', async () => {
    const { guard, users } = setup();
    vi.mocked(jwtVerify).mockResolvedValue({
      payload: { sub: 'u1', email: 'a@b.co' },
    } as never);
    const { ctx, request } = context('Bearer good');

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(jwtVerify).toHaveBeenCalledWith('good', 'jwks', {
      issuer: 'https://ref.supabase.co/auth/v1',
      audience: 'authenticated',
    });
    expect(users.resolveFromClaims).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'u1' }),
    );
    expect(request.user).toEqual(customer);
  });

  it('enforces roles from the database, not the token', async () => {
    const { guard } = setup({ roles: ['ADMIN'] });
    vi.mocked(jwtVerify).mockResolvedValue({
      payload: { sub: 'u1', role: 'ADMIN' },
    } as never);
    await expect(
      guard.canActivate(context('Bearer good').ctx),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets guests through public routes', async () => {
    const { guard, users } = setup({ isPublic: true });
    const { ctx, request } = context();
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user).toBeUndefined();
    expect(users.resolveFromClaims).not.toHaveBeenCalled();
  });

  it('reads a valid token on public routes and ignores a bad one', async () => {
    const { guard } = setup({ isPublic: true });

    vi.mocked(jwtVerify).mockResolvedValueOnce({
      payload: { sub: 'u1' },
    } as never);
    const signedIn = context('Bearer good');
    await expect(guard.canActivate(signedIn.ctx)).resolves.toBe(true);
    expect(signedIn.request.user).toEqual(customer);

    vi.mocked(jwtVerify).mockRejectedValueOnce(new Error('expired'));
    const stale = context('Bearer old');
    await expect(guard.canActivate(stale.ctx)).resolves.toBe(true);
    expect(stale.request.user).toBeUndefined();
  });
});
