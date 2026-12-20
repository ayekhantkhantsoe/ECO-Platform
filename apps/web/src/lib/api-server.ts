import 'server-only';

import { connection } from 'next/server';

import { api, ApiError } from '@/lib/api-client';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * The signed-in user's access token, read from the session cookie (refreshed by src/proxy.ts).
 * We only forward it: the API verifies it against Supabase's keys before trusting it.
 */
export async function getAccessToken(): Promise<string | undefined> {
  // Always per-request, even when auth isn't configured (so pages never prerender user data).
  await connection();
  if (!isSupabaseConfigured) return undefined;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token;
}

/** Calls the API as the signed-in user (Server Components and Server Actions only). */
export async function apiAsUser<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const accessToken = await getAccessToken();
  if (!accessToken) throw new ApiError(401, null);
  return api<T>(path, { ...init, accessToken, cache: 'no-store' });
}

/** The `code` an API error body carries, e.g. 'ADDRESS_LIMIT'. */
export function errorCode(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const body = error.body as { code?: unknown } | null;
  return typeof body?.code === 'string' ? body.code : undefined;
}
