'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { signUpWithPassword } from '@/lib/auth/actions';
import { AUTH_PATHS, withNext } from '@/lib/auth/paths';
import type { AuthFormState } from '@/lib/auth/validation';

import { FormMessage, PasswordField, PasswordRules, TextField } from './fields';
import { LocaleField } from './locale-field';
import { SocialSignIn } from './social-sign-in';
import { LegalNote } from './legal-note';

/** A3 — create an account with email and password. */
export function SignUpForm({ next }: { next: string }) {
  const t = useTranslations('auth');
  const [password, setPassword] = useState('');
  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    signUpWithPassword,
    {},
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-9 font-semibold">
          {t('signUp.title')}
        </h1>
        <p className="text-muted-foreground">
          {t('signUp.haveAccount')}{' '}
          <Link
            href={withNext(AUTH_PATHS.signIn, next)}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('signUp.signIn')}
          </Link>
        </p>
      </div>

      {state.error ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}

      <SocialSignIn next={next} />

      <form action={action} className="flex flex-col gap-4" noValidate>
        <LocaleField />
        <input type="hidden" name="next" value={next} />
        <TextField
          label={t('fields.fullName')}
          name="fullName"
          autoComplete="name"
          required
          maxLength={100}
          defaultValue={state.values?.fullName}
          error={state.fieldErrors?.fullName}
        />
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
          autoComplete="new-password"
          required
          dir="ltr"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={state.fieldErrors?.password}
          hint={<PasswordRules password={password} />}
        />
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-muted-foreground">
          {/* Marketing consent is opt-in: never pre-ticked. */}
          <input
            type="checkbox"
            name="marketingOptIn"
            className="mt-0.5 size-5 shrink-0 accent-primary"
          />
          {t('signUp.marketing')}
        </label>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? t('common.working') : t('signUp.submit')}
        </Button>
      </form>

      <LegalNote />
    </div>
  );
}
