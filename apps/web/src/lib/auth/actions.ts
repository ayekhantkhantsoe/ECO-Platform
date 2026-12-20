'use server';

import { DEFAULT_LOCALE, isLocale, type Locale } from '@eco/shared';

import { redirect as redirectExternal } from 'next/navigation';

import { redirect } from '@/i18n/navigation';
import { isSupabaseConfigured, publicEnv } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

import { AUTH_PATHS, safeNextPath, withNext } from './paths';
import { toE164 } from './phone';
import {
  authErrorKey,
  isEmail,
  isStrongPassword,
  type AuthFormState,
} from './validation';

// Every action re-checks its input on the server: the browser checks are only a convenience.

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

/** The link Supabase puts in confirmation and reset emails; see app/[locale]/auth/confirm. */
function confirmUrl(locale: Locale, next: string): string {
  const url = new URL(`/${locale}/auth/confirm`, publicEnv.siteUrl);
  url.searchParams.set('next', next);
  return url.toString();
}

/**
 * The locale comes from a hidden form field (components/auth/locale-field.tsx):
 * next-intl's getLocale() reads `next/root-params`, which Server Actions can't use.
 */
function formLocale(formData: FormData): Locale {
  const value = text(formData, 'locale');
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** A1 / A2 — sign in with email and password. */
export async function signInWithPassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = text(formData, 'email').trim();
  const password = text(formData, 'password');
  const next = safeNextPath(text(formData, 'next'));
  const values = { email };

  if (!isEmail(email))
    return { fieldErrors: { email: 'emailInvalid' }, values };
  if (!password)
    return { fieldErrors: { password: 'passwordRequired' }, values };
  if (!isSupabaseConfigured) return { error: 'notConfigured', values };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  const locale = formLocale(formData);

  if (error?.code === 'email_not_confirmed') {
    redirect({
      href: withNext(AUTH_PATHS.verifyEmail, next, { email }),
      locale,
    });
  }
  if (error) return { error: authErrorKey(error.code), values };

  redirect({ href: next, locale });
  return {};
}

/** A3 — create an account with email and password, then A4 (verify email). */
export async function signUpWithPassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const fullName = text(formData, 'fullName').trim();
  const email = text(formData, 'email').trim();
  const password = text(formData, 'password');
  const marketingOptIn = formData.get('marketingOptIn') === 'on';
  const next = safeNextPath(text(formData, 'next'));
  const values = { fullName, email };

  const fieldErrors: AuthFormState['fieldErrors'] = {};
  if (!fullName || fullName.length > 100) fieldErrors.fullName = 'nameRequired';
  if (!isEmail(email)) fieldErrors.email = 'emailInvalid';
  if (!isStrongPassword(password)) fieldErrors.password = 'passwordWeak';
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  if (!isSupabaseConfigured) return { error: 'notConfigured', values };

  const locale = formLocale(formData);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: confirmUrl(locale, next),
      // Read by the API when it creates the User row (UsersService.resolveFromClaims).
      data: { full_name: fullName, marketing_opt_in: marketingOptIn, locale },
    },
  });

  if (error) {
    const key = authErrorKey(error.code);
    return key === 'passwordWeak'
      ? { fieldErrors: { password: key }, values }
      : { error: key, values };
  }

  // "Confirm email" switched off in Supabase: the user is already signed in.
  if (data.session) redirect({ href: next, locale });

  redirect({
    href: withNext(AUTH_PATHS.verifyEmail, next, { email }),
    locale,
  });
  return {};
}

/** A4 — send the confirmation email again. Never reveals whether the email has an account. */
export async function resendConfirmation(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = text(formData, 'email').trim();
  const next = safeNextPath(text(formData, 'next'));
  if (!isEmail(email)) return { error: 'emailInvalid' };
  if (!isSupabaseConfigured) return { error: 'notConfigured' };

  const locale = formLocale(formData);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: confirmUrl(locale, next) },
  });
  if (error && authErrorKey(error.code) === 'rateLimited')
    return { error: 'rateLimited' };
  return { sent: true };
}

/** A7 — email a password-reset link. Same answer whether or not the account exists. */
export async function requestPasswordReset(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = text(formData, 'email').trim();
  const values = { email };
  if (!isEmail(email))
    return { fieldErrors: { email: 'emailInvalid' }, values };
  if (!isSupabaseConfigured) return { error: 'notConfigured', values };

  const locale = formLocale(formData);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: confirmUrl(locale, AUTH_PATHS.resetPassword),
  });
  if (error && authErrorKey(error.code) === 'rateLimited')
    return { error: 'rateLimited', values };
  return { sent: true, values };
}

/** A8 — set a new password. Needs the session created by the reset link (auth/confirm). */
export async function updatePassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const password = text(formData, 'password');
  const confirmPassword = text(formData, 'confirmPassword');
  const signOutOthers = formData.get('signOutOthers') === 'on';

  if (!isStrongPassword(password))
    return { fieldErrors: { password: 'passwordWeak' } };
  if (password !== confirmPassword)
    return { fieldErrors: { confirmPassword: 'passwordMismatch' } };
  if (!isSupabaseConfigured) return { error: 'notConfigured' };

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims) return { error: 'linkExpired' };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const key = authErrorKey(error.code);
    return key === 'passwordWeak' || key === 'samePassword'
      ? { fieldErrors: { password: key } }
      : { error: key };
  }
  if (signOutOthers) await supabase.auth.signOut({ scope: 'others' });

  redirect({ href: '/account', locale: formLocale(formData) });
  return {};
}

export async function signOut(formData: FormData): Promise<void> {
  if (isSupabaseConfigured) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect({ href: '/', locale: formLocale(formData) });
}

/**
 * A1 / A2 / A3 — "Continue with Google". Supabase returns Google's consent URL; the PKCE
 * code verifier is saved in a cookie here, and app/[locale]/auth/confirm finishes the
 * sign-in when Google sends the user back (always the same browser, so PKCE is fine).
 */
export async function signInWithGoogle(formData: FormData): Promise<void> {
  const locale = formLocale(formData);
  const next = safeNextPath(text(formData, 'next'));
  const failed = withNext(AUTH_PATHS.signIn, next, { error: 'oauth' });

  if (!isSupabaseConfigured || !publicEnv.authGoogleEnabled)
    redirect({ href: failed, locale });

  const redirectTo = new URL(confirmUrl(locale, next));
  redirectTo.searchParams.set('flow', 'oauth');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirectTo.toString() },
  });
  if (error || !data.url) {
    console.warn(
      `[auth/google] ${error?.code ?? ''} ${error?.message ?? 'no URL'}`,
    );
    redirect({ href: failed, locale });
  }
  redirectExternal(data.url!);
}

export type PhoneFormState = AuthFormState & {
  /** E.164 number the code was sent to; set means "show the code step". */
  phone?: string;
  /** Changes on every successful send, so the form can restart its resend timer. */
  sentAt?: number;
};

/**
 * A5 / A6 — phone sign-in with an SMS code. One action, three intents:
 * "send" (step 1), "resend" and "verify" (step 2). New numbers get an account automatically.
 */
export async function phoneSignIn(
  prev: PhoneFormState,
  formData: FormData,
): Promise<PhoneFormState> {
  const intent = text(formData, 'intent');
  const locale = formLocale(formData);
  const next = safeNextPath(text(formData, 'next'));
  if (!isSupabaseConfigured || !publicEnv.authPhoneEnabled)
    return { ...prev, error: 'notConfigured' };

  const supabase = await createSupabaseServerClient();

  if (intent === 'verify') {
    const phone = prev.phone;
    const token = text(formData, 'code').replace(/\D/g, '');
    if (!phone) return { error: 'generic' };
    if (token.length !== 6)
      return {
        ...prev,
        error: undefined,
        fieldErrors: { code: 'codeInvalid' },
      };

    const { error } = await supabase.auth.verifyOtp({
      phone,
      token,
      type: 'sms',
    });
    if (error) {
      const key = authErrorKey(error.code);
      return {
        ...prev,
        error: key === 'rateLimited' ? key : undefined,
        fieldErrors:
          key === 'rateLimited' ? undefined : { code: 'codeInvalid' },
      };
    }
    redirect({ href: next, locale });
  }

  // "send" or "resend"
  const phone =
    intent === 'resend' && prev.phone
      ? prev.phone
      : toE164(text(formData, 'country'), text(formData, 'phone'));
  if (!phone) return { fieldErrors: { phone: 'phoneInvalid' } };

  const { error } = await supabase.auth.signInWithOtp({ phone });
  if (error) {
    console.warn(`[auth/phone] ${error.code ?? ''} ${error.message}`);
    const key = authErrorKey(error.code);
    return intent === 'resend'
      ? { ...prev, error: key, fieldErrors: undefined }
      : { error: key };
  }
  return { phone, sentAt: Date.now() };
}
