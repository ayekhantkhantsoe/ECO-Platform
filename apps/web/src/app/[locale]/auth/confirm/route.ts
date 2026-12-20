import { DEFAULT_LOCALE, isLocale } from '@eco/shared';
import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';

import { AUTH_PATHS, safeNextPath, withNext } from '@/lib/auth/paths';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const EMAIL_OTP_TYPES: ReadonlySet<string> = new Set<EmailOtpType>([
  'signup',
  'email',
  'recovery',
  'invite',
  'magiclink',
  'email_change',
]);

/**
 * Landing point for links in Supabase emails (sign-up confirmation, password reset).
 *
 * - `?token_hash=…&type=…` (recommended email templates, see docs/AUTH.md): works even when the
 *   email is opened on another device or browser.
 * - `?code=…` (Supabase's default PKCE links, and OAuth later): only works in the browser that
 *   started the flow.
 *
 * On success the session cookie is set and the user goes to `next`
 * (or to the new-password screen for a reset link).
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<'/[locale]/auth/confirm'>,
) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const { searchParams } = request.nextUrl;

  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const code = searchParams.get('code');
  const rawNext = searchParams.get('next');
  const next = safeNextPath(rawNext);
  // Reset emails carry next=/reset-password (safeNextPath drops auth pages, so check the raw value).
  const isOAuth = searchParams.get('flow') === 'oauth';
  const isRecovery =
    type === 'recovery' || rawNext === AUTH_PATHS.resetPassword;

  // Why the link failed, printed in the `pnpm dev` terminal (never shown to the user).
  let failure: string | undefined = 'link has no token_hash or code';
  if (!isSupabaseConfigured) failure = 'Supabase is not configured';
  else if (searchParams.get('error_code') || searchParams.get('error')) {
    // Supabase already rejected the link (e.g. otp_expired) and sent the user here.
    failure = `Supabase: ${searchParams.get('error_code') ?? searchParams.get('error')} ${searchParams.get('error_description') ?? ''}`;
  } else {
    const supabase = await createSupabaseServerClient();
    if (tokenHash && type && EMAIL_OTP_TYPES.has(type)) {
      const { error } = await supabase.auth.verifyOtp({
        type: type as EmailOtpType,
        token_hash: tokenHash,
      });
      failure = error
        ? `verifyOtp: ${error.code ?? ''} ${error.message}`
        : undefined;
    } else if (code) {
      // Default Supabase email links (PKCE). Needs the code-verifier cookie, so it only works
      // in the browser where the user signed up. Supabase has already confirmed the email by now.
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      failure = error
        ? `exchangeCodeForSession: ${error.code ?? ''} ${error.message}`
        : undefined;
    }
  }
  const ok = !failure;
  if (failure) console.warn(`[auth/confirm] ${failure}`);

  const to = (path: string) =>
    NextResponse.redirect(
      new URL(`/${locale}${path === '/' ? '' : path}`, request.url),
    );

  if (!ok) {
    if (isOAuth)
      return to(withNext(AUTH_PATHS.signIn, next, { error: 'oauth' }));
    return to(
      `${isRecovery ? AUTH_PATHS.forgotPassword : AUTH_PATHS.signIn}?error=link`,
    );
  }
  return to(isRecovery ? AUTH_PATHS.resetPassword : next);
}
