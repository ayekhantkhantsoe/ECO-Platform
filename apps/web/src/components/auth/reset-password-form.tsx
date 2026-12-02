'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { updatePassword } from '@/lib/auth/actions';
import { AUTH_PATHS } from '@/lib/auth/paths';
import type { AuthFormState } from '@/lib/auth/validation';

import { FormMessage, PasswordField, PasswordRules } from './fields';
import { LocaleField } from './locale-field';

/** A8 — choose a new password after opening the reset link. */
export function ResetPasswordForm() {
  const t = useTranslations('auth');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    updatePassword,
    {},
  );
  const matches = confirmPassword.length > 0 && confirmPassword === password;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">
        {t('reset.title')}
      </h1>

      {state.error === 'linkExpired' ? (
        <FormMessage tone="error">
          {t('errors.linkExpired')}{' '}
          <Link
            href={AUTH_PATHS.forgotPassword}
            className="font-semibold underline underline-offset-4"
          >
            {t('forgot.requestNew')}
          </Link>
        </FormMessage>
      ) : state.error ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}

      <form action={action} className="flex flex-col gap-4" noValidate>
        <LocaleField />
        <PasswordField
          label={t('fields.newPassword')}
          name="password"
          autoComplete="new-password"
          required
          dir="ltr"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={state.fieldErrors?.password}
          hint={<PasswordRules password={password} />}
        />
        <PasswordField
          label={t('fields.confirmPassword')}
          name="confirmPassword"
          autoComplete="new-password"
          required
          dir="ltr"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          error={state.fieldErrors?.confirmPassword}
          hint={
            matches ? (
              <p className="text-sm text-success">{t('rules.match')}</p>
            ) : null
          }
        />
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-muted-foreground">
          <input
            type="checkbox"
            name="signOutOthers"
            defaultChecked
            className="mt-0.5 size-5 shrink-0 accent-primary"
          />
          {t('reset.signOutOthers')}
        </label>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? t('common.working') : t('reset.submit')}
        </Button>
      </form>
    </div>
  );
}
