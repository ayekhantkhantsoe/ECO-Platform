import { isLocale, type Locale } from '@eco/shared';

/** Auth pages, without the locale prefix. */
export const AUTH_PATHS = {
  signIn: '/sign-in',
  phone: '/sign-in/phone',
  signUp: '/sign-up',
  verifyEmail: '/verify-email',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
} as const;

/** Paths (without locale) that need a signed-in user. Roles are checked by the API, not here. */
const PROTECTED_PREFIXES = ['/checkout', '/account', '/admin'];

/** Paths (without locale) a signed-in user has no reason to see. */
const GUEST_ONLY_PATHS: string[] = [
  AUTH_PATHS.signIn,
  AUTH_PATHS.signUp,
  AUTH_PATHS.phone,
];

export function isProtectedPath(path: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export function isGuestOnlyPath(path: string): boolean {
  return GUEST_ONLY_PATHS.includes(path);
}

/**
 * Splits "/ar/checkout?x=1"-style pathnames into the locale and the path after it.
 * The path never carries the locale, so it can be passed to next-intl's Link/redirect.
 */
export function splitLocale(pathname: string): {
  locale: Locale | undefined;
  path: string;
} {
  const [, first = '', ...rest] = pathname.split('/');
  if (!isLocale(first)) return { locale: undefined, path: pathname || '/' };
  return { locale: first, path: `/${rest.join('/')}` };
}

/**
 * Where to send the user after signing in. Only same-site paths are allowed, so a crafted
 * `?next=https://evil.example` or `//evil.example` link can't bounce users off-site.
 * Returns a path without the locale prefix (next-intl adds it).
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== 'string' || value.length > 512) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
    return '/';
  // Reject control characters, which some browsers strip and turn into "//host".
  if (/[\u0000-\u001f\u007f]/.test(value)) return '/';
  const { locale, path } = splitLocale(value);
  const withoutLocale = locale ? path : value;
  // Never bounce back into an auth page after signing in.
  const [pathname] = withoutLocale.split('?');
  if (Object.values(AUTH_PATHS).some((p) => p === pathname)) return '/';
  return withoutLocale;
}

/** Builds "/sign-in?next=…" style hrefs (without locale) that keep the return path. */
export function withNext(
  path: string,
  next: string,
  extra?: Record<string, string>,
): string {
  const params = new URLSearchParams(extra);
  if (next !== '/') params.set('next', next);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/** First value of a search param (Next gives string | string[] | undefined). */
export function param(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
