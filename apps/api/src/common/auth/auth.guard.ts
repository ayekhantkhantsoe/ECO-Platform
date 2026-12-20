import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

import type { Env } from '../../config/env.js';
import type { Role } from '../../generated/prisma/enums.js';
import { UsersService } from '../../modules/users/users.service.js';
import type { AuthUser, TokenClaims } from './auth-user.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators.js';

/**
 * Global guard: every route requires a valid Supabase access token unless marked @Public().
 * Tokens are verified against the project's JWKS (asymmetric signing keys), so the API
 * never needs the Supabase JWT secret. The caller's role comes from our User table.
 *
 * On a @Public() route a valid token is still read (optional auth), so guest-friendly
 * routes such as the cart can tell a signed-in caller apart. A bad token there is ignored.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private jwks: JWTVerifyGetKey | undefined;
  private readonly supabaseUrl: string;

  constructor(
    private readonly reflector: Reflector,
    private readonly users: UsersService,
    config: ConfigService<Env, true>,
  ) {
    this.supabaseUrl = config.get('SUPABASE_URL', { infer: true });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      targets,
    );

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: AuthUser;
    }>();
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');

    if (isPublic) {
      if (token) {
        const claims = await this.verify(token).catch(() => undefined);
        if (claims) request.user = await this.users.resolveFromClaims(claims);
      }
      return true;
    }

    if (!token) throw new UnauthorizedException();
    request.user = await this.users.resolveFromClaims(await this.verify(token));

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      targets,
    );
    if (roles && !roles.includes(request.user.role))
      throw new ForbiddenException();
    return true;
  }

  private async verify(token: string): Promise<TokenClaims> {
    if (!this.supabaseUrl)
      throw new UnauthorizedException('Auth is not configured (SUPABASE_URL)');
    this.jwks ??= createRemoteJWKSet(
      new URL('/auth/v1/.well-known/jwks.json', this.supabaseUrl),
    );
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: new URL('/auth/v1', this.supabaseUrl).toString(),
        audience: 'authenticated',
      });
      if (typeof payload.sub !== 'string' || !payload.sub)
        throw new Error('missing sub');
      return payload as TokenClaims & typeof payload;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
