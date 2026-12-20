import { DEFAULT_LOCALE } from '@eco/shared';
import { createServerClient } from '@supabase/ssr';
import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';

import { routing } from './i18n/routing';
import {
  AUTH_PATHS,
  isGuestOnlyPath,
  isProtectedPath,
  safeNextPath,
  splitLocale,
  withNext,
} from './lib/auth/paths';
import { isSupabaseConfigured, publicEnv } from './lib/env';

const handleI18nRouting = createMiddleware(routing);

/**
 * 1. next-intl: locale prefix and redirects ("/" → "/en").
 * 2. Supabase: refresh the session cookie so Server Components see a valid token.
 * 3. Gate: /checkout, /account and /admin need a signed-in user (spec: auth is a
 *    return-to-action gate). Staff roles are enforced by the API, not here.
 */
export default async function proxy(request: NextRequest) {
  const response = handleI18nRouting(request);

  // next-intl is redirecting (e.g. adding the locale); let that happen first.
  if (response.headers.has('location') || !isSupabaseConfigured)
    return response;

  const supabase = createServerClient(
    publicEnv.supabaseUrl,
    publicEnv.supabasePublishableKey,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet, headers) => {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          // Responses that set auth cookies must never be cached by a CDN.
          Object.entries(headers ?? {}).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  // Verifies the token (and refreshes it when it has expired). Do not put code between
  // createServerClient and this call.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);

  const { locale = DEFAULT_LOCALE, path } = splitLocale(
    request.nextUrl.pathname,
  );

  if (!signedIn && isProtectedPath(path)) {
    const next = `${path}${request.nextUrl.search}`;
    const reason = path.startsWith('/checkout')
      ? { reason: 'checkout' }
      : undefined;
    return redirectKeepingCookies(
      request,
      response,
      `/${locale}${withNext(AUTH_PATHS.signIn, next, reason)}`,
    );
  }

  if (signedIn && isGuestOnlyPath(path)) {
    const next = safeNextPath(request.nextUrl.searchParams.get('next'));
    return redirectKeepingCookies(
      request,
      response,
      `/${locale}${next === '/' ? '' : next}`,
    );
  }

  return response;
}

/** A redirect that still carries any refreshed session cookies. */
function redirectKeepingCookies(
  request: NextRequest,
  from: NextResponse,
  to: string,
) {
  const redirect = NextResponse.redirect(new URL(to, request.url));
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  redirect.headers.set('cache-control', 'private, no-store');
  return redirect;
}

export const config = {
  // Everything except API routes, Next internals and files with an extension.
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
