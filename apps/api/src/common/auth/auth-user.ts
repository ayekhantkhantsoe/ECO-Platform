import type { Role } from '../../generated/prisma/enums.js';

/** The caller, resolved from a verified Supabase access token plus our User row. */
export type AuthUser = {
  /** Supabase auth user id — also our User.id */
  id: string;
  email: string | null;
  /** E.164, e.g. "+971501234567" */
  phone: string | null;
  /** Loaded from the User table. Never taken from the token or the client. */
  role: Role;
};

/** The Supabase access-token claims the API reads. */
export type TokenClaims = {
  sub: string;
  email?: string;
  /** Supabase sends phone numbers without the leading "+". */
  phone?: string;
  user_metadata?: {
    full_name?: unknown;
    marketing_opt_in?: unknown;
    locale?: unknown;
  };
};
