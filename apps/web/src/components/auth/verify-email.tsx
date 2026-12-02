'use client';

import { Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resendConfirmation } from '@/lib/auth/actions';
import { AUTH_PATHS, withNext } from '@/lib/auth/paths';
import type { AuthFormState } from '@/lib/auth/validation';

import { FormMessage } from './fields';
import { LocaleField } from './locale-field';

const RESEND_COOLDOWN_SECONDS = 60;

/** A4 — "Check your email" after sign-up, with a rate-limited resend. */
export function VerifyEmail({ email, next }: { email: string; next: string }) {
  const t = useTranslations('auth');

  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    resendConfirmation,
    {},
  );
  const [secondsLeft, setSecondsLeft] = useState(RESEND_COOLDOWN_SECONDS);

  // Restart the cooldown after each successful resend.
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state.sent) setSecondsLeft(RESEND_COOLDOWN_SECONDS);
  }

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <span className="flex size-20 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <Mail aria-hidden className="size-9" />
      </span>
      <div className="flex flex-col gap-3">
        <h1 className="text-[28px] leading-9 font-semibold">
          {t('verify.title')}
        </h1>
        <p className="leading-relaxed text-muted-foreground">
          {email
            ? t.rich('verify.body', {
                email: () => (
                  <bdi dir="ltr" className="font-semibold text-foreground">
                    {email}
                  </bdi>
                ),
              })
            : t('verify.bodyNoEmail')}
        </p>
      </div>

      <div className="w-full text-start">
        <FormMessage tone="info">{t('verify.bagSaved')}</FormMessage>
      </div>

      {state.error ? (
        <div className="w-full text-start">
          <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
        </div>
      ) : state.sent ? (
        <div className="w-full text-start">
          <FormMessage tone="success">{t('verify.resent')}</FormMessage>
        </div>
      ) : null}

      <div className="flex w-full flex-col gap-3">
        <Button asChild className="w-full">
          {/* The email link signs the user in; this just continues where they were going. */}
          <Link href={next}>{t('verify.continue')}</Link>
        </Button>
        {email ? (
          <form action={action}>
            <LocaleField />
            <input type="hidden" name="email" value={email} />
            <input type="hidden" name="next" value={next} />
            <Button
              type="submit"
              variant="outline"
              className="w-full"
              disabled={pending || secondsLeft > 0}
            >
              {secondsLeft > 0
                ? t('verify.resendIn', { seconds: secondsLeft })
                : t('verify.resend')}
            </Button>
          </form>
        ) : null}
      </div>

      <p className="text-sm leading-relaxed text-muted-foreground">
        {t('verify.help')} {t('verify.wrongEmail')}{' '}
        <Link
          href={withNext(AUTH_PATHS.signUp, next)}
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t('verify.changeEmail')}
        </Link>
      </p>
    </div>
  );
}
