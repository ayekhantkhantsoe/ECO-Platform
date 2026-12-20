'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';

import { FormMessage, TextField } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { updateProfile, type ProfileFormState } from '@/lib/account/actions';
import type { Profile } from '@/lib/account/data';

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'العربية' },
] as const;

/** U1 personal details: name, preferred language for emails, marketing consent. */
export function ProfileForm({ profile }: { profile: Profile }) {
  const t = useTranslations('account.profile');
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(
    updateProfile,
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-5">
      {state.saved ? (
        <FormMessage tone="success">{t('saved')}</FormMessage>
      ) : null}
      {state.error && state.error !== 'nameRequired' ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <TextField
            label={t('fullName')}
            name="fullName"
            autoComplete="name"
            defaultValue={profile.fullName ?? ''}
            required
            aria-invalid={state.error === 'nameRequired' || undefined}
          />
          {state.error === 'nameRequired' ? (
            <p className="text-sm text-destructive">
              {t('errors.nameRequired')}
            </p>
          ) : null}
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {t('language')}
          <select
            name="language"
            defaultValue={profile.locale}
            className="h-12 rounded-md border border-input bg-card px-4 text-base font-normal"
          >
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value} lang={l.value}>
                {l.label}
              </option>
            ))}
          </select>
          <span className="font-normal text-muted-foreground">
            {t('languageHint')}
          </span>
        </label>
      </div>

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="marketingOptIn"
          defaultChecked={profile.marketingOptIn}
          className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
        />
        <span className="flex flex-col gap-0.5">
          {t('marketing')}
          <span className="text-sm text-muted-foreground">
            {t('marketingHint')}
          </span>
        </span>
      </label>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? t('saving') : t('save')}
        </Button>
      </div>
    </form>
  );
}
