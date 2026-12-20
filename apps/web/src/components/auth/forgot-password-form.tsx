'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { requestPasswordReset } from '@/lib/auth/actions';
import { AUTH_PATHS } from '@/lib/auth/paths';
import type { AuthFormState } from '@/lib/auth/validation';

import { FormMessage, TextField } from './fields';
import { LocaleField } from './locale-field';

/** A7 — request a reset link. The answer is the same whether or not the account exists. */
export function ForgotPasswordForm({ linkError }: { linkError: boolean }) {
  const t = useTranslations('auth');
  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    requestPasswordReset,
    {},
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-9 font-semibold">
          {t('forgot.title')}
        </h1>
        <p className="leading-relaxed text-muted-foreground">
          {t('forgot.body')}
        </p>
      </div>

      {linkError && !state.sent && !state.error ? (
        <FormMessage tone="error">
          {t('errors.linkExpired')} {t('forgot.requestNew')}
        </FormMessage>
      ) : null}
      {state.error ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}

      {state.sent ? (
        <FormMessage tone="success">
          <strong className="block font-semibold">
            {t('forgot.sentTitle')}
          </strong>
          {t.rich('forgot.sentBody', {
            email: () => <bdi dir="ltr">{state.values?.email}</bdi>,
          })}
        </FormMessage>
      ) : (
        <form action={action} className="flex flex-col gap-4" noValidate>
          <LocaleField />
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
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? t('common.working') : t('forgot.submit')}
          </Button>
        </form>
      )}

      <p className="text-sm leading-relaxed text-muted-foreground">
        {t('forgot.socialHint')}
      </p>
      <Link
        href={AUTH_PATHS.signIn}
        className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
      >
        {t('forgot.backToSignIn')}
      </Link>
    </div>
  );
}
