'use client';

import { ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { signInWithPassword } from '@/lib/auth/actions';
import { AUTH_PATHS, withNext } from '@/lib/auth/paths';
import type { AuthFormState } from '@/lib/auth/validation';

import { FormMessage, PasswordField, TextField } from './fields';
import { LocaleField } from './locale-field';
import { SocialSignIn } from './social-sign-in';
import { LegalNote } from './legal-note';

/**
 * A1 (sign in) and A2 (checkout gate, `?reason=checkout`).
 * Apple, Google and phone buttons are added with those providers (next auth slices).
 */
export function SignInForm({
  next,
  isCheckoutGate,
  linkError,
  oauthError,
}: {
  /** Already passed through safeNextPath. */
  next: string;
  isCheckoutGate: boolean;
  linkError: boolean;
  /** Google (or another provider) sign-in was cancelled or failed. */
  oauthError: boolean;
}) {
  const t = useTranslations('auth');

  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    signInWithPassword,
    {},
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-9 font-semibold">
          {isCheckoutGate ? t('signIn.gateTitle') : t('signIn.title')}
        </h1>
        <p className="text-muted-foreground">
          {t('signIn.newHere')}{' '}
          <Link
            href={withNext(AUTH_PATHS.signUp, next)}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('signIn.createAccount')}
          </Link>
        </p>
      </div>

      {isCheckoutGate ? (
        <div className="flex items-start gap-3 rounded-lg bg-accent px-4 py-3 text-sm leading-relaxed text-accent-foreground">
          <ShoppingBag aria-hidden className="mt-0.5 size-5 shrink-0" />
          {t('signIn.gateBody')}
        </div>
      ) : null}

      {oauthError && !state.error ? (
        <FormMessage tone="error">{t('errors.oauthFailed')}</FormMessage>
      ) : null}
      {linkError && !state.error ? (
        <FormMessage tone="error">
          {t('errors.linkExpired')} {t('signIn.linkHint')}
        </FormMessage>
      ) : null}
      {state.error ? (
        <FormMessage tone="error">
          {t(`errors.${state.error}`)}{' '}
          {state.error === 'invalidCredentials' ? (
            <Link
              href={AUTH_PATHS.forgotPassword}
              className="font-semibold underline underline-offset-4"
            >
              {t('signIn.resetLink')}
            </Link>
          ) : null}
        </FormMessage>
      ) : null}

      <SocialSignIn next={next} />

      <form action={action} className="flex flex-col gap-4" noValidate>
        <LocaleField />
        <input type="hidden" name="next" value={next} />
        <TextField
          label={t('fields.email')}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          dir="ltr"
          defaultValue={state.values?.email}
          error={state.fieldErrors?.email}
        />
        <PasswordField
          label={t('fields.password')}
          name="password"
          autoComplete="current-password"
          required
          dir="ltr"
          error={state.fieldErrors?.password}
          labelAside={
            <Link
              href={AUTH_PATHS.forgotPassword}
              className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
            >
              {t('signIn.forgot')}
            </Link>
          }
        />
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? t('common.working') : t('signIn.submit')}
        </Button>
      </form>

      <LegalNote />
    </div>
  );
}
