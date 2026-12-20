'use client';

import { ShieldCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState, useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { phoneSignIn, type PhoneFormState } from '@/lib/auth/actions';
import { AUTH_PATHS, withNext } from '@/lib/auth/paths';
import { countryOptions, DEFAULT_COUNTRY, maskPhone } from '@/lib/auth/phone';

import { FormMessage, TextField } from './fields';
import { LocaleField } from './locale-field';

const RESEND_COOLDOWN_SECONDS = 60;

/**
 * A5 (phone number) and A6 (SMS code) as one screen: the number stays in form state,
 * never in the URL. A new number gets an account automatically.
 */
export function PhoneSignInForm({ next }: { next: string }) {
  // "Use a different number" remounts the steps, which clears the action state.
  const [attempt, setAttempt] = useState(0);
  return (
    <PhoneSteps
      key={attempt}
      next={next}
      onRestart={() => setAttempt((n) => n + 1)}
    />
  );
}

function PhoneSteps({
  next,
  onRestart,
}: {
  next: string;
  onRestart: () => void;
}) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const [state, action, pending] = useActionState<PhoneFormState, FormData>(
    phoneSignIn,
    {},
  );
  const onCodeStep = Boolean(state.phone);

  // Resend cooldown restarts each time a code is sent.
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [lastSentAt, setLastSentAt] = useState<number | undefined>();
  if (state.sentAt !== lastSentAt) {
    setLastSentAt(state.sentAt);
    if (state.sentAt) setSecondsLeft(RESEND_COOLDOWN_SECONDS);
  }
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const hidden = (
    <>
      <LocaleField />
      <input type="hidden" name="next" value={next} />
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          {t('phone.step', { step: onCodeStep ? 2 : 1 })}
        </p>
        <h1 className="text-[28px] leading-9 font-semibold">
          {onCodeStep ? t('phone.codeTitle') : t('phone.numberTitle')}
        </h1>
        <p className="leading-relaxed text-muted-foreground">
          {onCodeStep
            ? t.rich('phone.codeBody', {
                phone: () => (
                  <bdi dir="ltr" className="font-semibold text-foreground">
                    {maskPhone(state.phone!)}
                  </bdi>
                ),
              })
            : t('phone.numberBody')}
        </p>
      </div>

      {state.error ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}

      {!onCodeStep ? (
        <form action={action} className="flex flex-col gap-4" noValidate>
          {hidden}
          <input type="hidden" name="intent" value="send" />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="country" className="text-sm font-medium">
              {t('phone.country')}
            </label>
            <select
              id="country"
              name="country"
              defaultValue={DEFAULT_COUNTRY}
              autoComplete="tel-country-code"
              className="h-12 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <TextField
            label={t('phone.number')}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            required
            dir="ltr"
            placeholder="50 123 4567"
            error={state.fieldErrors?.phone}
            hint={
              <p className="text-sm text-muted-foreground">
                {t('phone.smsRates')}
              </p>
            }
          />
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? t('common.working') : t('phone.sendCode')}
          </Button>
        </form>
      ) : (
        <>
          <form action={action} className="flex flex-col gap-4" noValidate>
            {hidden}
            <input type="hidden" name="intent" value="verify" />
            {/* One field, not six boxes: paste and SMS autofill work everywhere (spec §8). */}
            <TextField
              label={t('phone.code')}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              required
              dir="ltr"
              autoFocus
              className="text-center text-2xl tracking-[0.5em]"
              error={state.fieldErrors?.code}
            />
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? t('common.working') : t('phone.verify')}
            </Button>
          </form>

          <form
            action={action}
            className="flex items-center justify-between gap-3 text-sm text-muted-foreground"
          >
            {hidden}
            <input type="hidden" name="intent" value="resend" />
            <span>{t('phone.didntGetIt')}</span>
            <Button
              type="submit"
              variant="link"
              size="compact"
              disabled={pending || secondsLeft > 0}
              className="px-0"
            >
              {secondsLeft > 0
                ? t('phone.resendIn', { seconds: secondsLeft })
                : t('phone.resend')}
            </Button>
          </form>

          <button
            type="button"
            onClick={onRestart}
            className="w-fit text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('phone.changeNumber')}
          </button>

          <div className="flex items-start gap-2.5 rounded-lg border bg-card px-4 py-3 text-sm leading-relaxed text-muted-foreground">
            <ShieldCheck
              aria-hidden
              className="mt-0.5 size-5 shrink-0 text-primary"
            />
            {t('phone.neverShare')}
          </div>
        </>
      )}

      <p className="text-sm text-muted-foreground">
        {t('phone.preferEmail')}{' '}
        <Link
          href={withNext(AUTH_PATHS.signIn, next)}
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t('phone.useEmail')}
        </Link>
      </p>
    </div>
  );
}
