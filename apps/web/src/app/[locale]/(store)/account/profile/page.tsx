import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ProfileForm } from '@/components/account/profile-form';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getProfile } from '@/lib/account/data';
import { signOut } from '@/lib/auth/actions';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('profile'), robots: { index: false } };
}

/** U1 — profile, contact details and the ways this account can sign in. */
export default async function ProfilePage() {
  const t = await getTranslations('account.profile');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('title')}
      </h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-96 animate-pulse rounded-xl bg-muted" />
        }
      >
        <ProfileContent />
      </Suspense>
    </div>
  );
}

async function ProfileContent() {
  await connection();
  const t = await getTranslations('account.profile');
  const locale = await getLocale();
  const profile = await getProfile();
  const providers = await signInProviders();

  const methods = [
    { key: 'email', on: providers.has('email') },
    { key: 'google', on: providers.has('google') },
    { key: 'apple', on: providers.has('apple') },
    { key: 'phone', on: providers.has('phone') },
  ] as const;

  return (
    <>
      <section
        aria-labelledby="details"
        className="flex flex-col gap-5 rounded-xl border bg-card p-6"
      >
        <h2 id="details" className="text-lg font-semibold">
          {t('details')}
        </h2>
        <ProfileForm profile={profile} />
      </section>

      <section
        aria-labelledby="contact"
        className="flex flex-col rounded-xl border bg-card p-6"
      >
        <h2 id="contact" className="mb-2 text-lg font-semibold">
          {t('contact')}
        </h2>
        <dl>
          <div className="flex flex-wrap justify-between gap-2 border-t py-3.5">
            <dt className="text-muted-foreground">{t('email')}</dt>
            <dd dir="ltr">{profile.email ?? t('none')}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 border-t py-3.5">
            <dt className="text-muted-foreground">{t('phone')}</dt>
            <dd dir="ltr">{profile.phone ?? t('none')}</dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">{t('contactHint')}</p>
      </section>

      <section
        aria-labelledby="methods"
        className="flex flex-col rounded-xl border bg-card p-6"
      >
        <h2 id="methods" className="text-lg font-semibold">
          {t('methods')}
        </h2>
        <ul className="mt-2">
          {methods.map(({ key, on }) => (
            <li
              key={key}
              className="flex flex-wrap items-center justify-between gap-3 border-t py-3.5"
            >
              <span className="font-medium">{t(`method.${key}`)}</span>
              <span className="flex items-center gap-4">
                <span className={on ? 'text-success' : 'text-muted-foreground'}>
                  {on ? t('connected') : t('notConnected')}
                </span>
                {key === 'email' && on ? (
                  <Link
                    href="/forgot-password"
                    className="font-semibold text-primary hover:underline"
                  >
                    {t('changePassword')}
                  </Link>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <form action={signOut}>
        <input type="hidden" name="locale" value={locale} />
        <Button type="submit" variant="outline">
          {t('signOut')}
        </Button>
      </form>
    </>
  );
}

/** Which sign-in methods are linked to this account (Supabase identities). */
async function signInProviders(): Promise<Set<string>> {
  if (!isSupabaseConfigured) return new Set();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  return new Set((data.user?.identities ?? []).map((i) => i.provider));
}
