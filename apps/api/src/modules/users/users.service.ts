import { isLocale } from '@eco/shared';
import { ConflictException, Injectable, Logger } from '@nestjs/common';

import type { AuthUser, TokenClaims } from '../../common/auth/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export type ProfileUpdate = {
  fullName?: string;
  locale?: string;
  marketingOptIn?: boolean;
};

const AUTH_SELECT = { id: true, email: true, phone: true, role: true } as const;

const PROFILE_SELECT = {
  id: true,
  email: true,
  phone: true,
  fullName: true,
  role: true,
  locale: true,
  marketingOptIn: true,
  createdAt: true,
} as const;

/** Prisma's error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = 'P2002';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Maps a verified Supabase token to our User row: creates it on the first call,
   * and keeps email/phone in step when the user changes them in Supabase.
   * The role always comes from the database.
   */
  async resolveFromClaims(claims: TokenClaims): Promise<AuthUser> {
    const email = normalizeEmail(claims.email);
    const phone = normalizePhone(claims.phone);

    const existing = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: AUTH_SELECT,
    });

    if (!existing) return this.create(claims, email, phone);

    if (existing.email !== email || existing.phone !== phone) {
      return this.prisma.user.update({
        where: { id: claims.sub },
        data: { email, phone },
        select: AUTH_SELECT,
      });
    }
    return existing;
  }

  getProfile(id: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: PROFILE_SELECT,
    });
  }

  updateProfile(id: string, update: ProfileUpdate) {
    return this.prisma.user.update({
      where: { id },
      data: update,
      select: PROFILE_SELECT,
    });
  }

  private async create(
    claims: TokenClaims,
    email: string | null,
    phone: string | null,
  ): Promise<AuthUser> {
    const meta = claims.user_metadata ?? {};
    try {
      return await this.prisma.user.create({
        data: {
          id: claims.sub,
          email,
          phone,
          fullName: cleanName(meta.full_name),
          locale:
            typeof meta.locale === 'string' && isLocale(meta.locale)
              ? meta.locale
              : undefined,
          marketingOptIn: meta.marketing_opt_in === true,
        },
        select: AUTH_SELECT,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Two first requests raced: the other one created the row.
      const row = await this.prisma.user.findUnique({
        where: { id: claims.sub },
        select: AUTH_SELECT,
      });
      if (row) return row;
      // Another User row already holds this email/phone (e.g. the auth user was deleted and recreated).
      this.logger.error(
        `User ${claims.sub}: email or phone already belongs to another user row`,
      );
      throw new ConflictException('Account conflict');
    }
  }
}

export function normalizeEmail(value: string | undefined): string | null {
  const email = value?.trim().toLowerCase();
  return email ? email : null;
}

export function normalizePhone(value: string | undefined): string | null {
  const digits = value?.replace(/[^\d]/g, '');
  return digits ? `+${digits}` : null;
}

function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().slice(0, 100);
  return name ? name : null;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === UNIQUE_VIOLATION
  );
}
