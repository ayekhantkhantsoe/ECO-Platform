'use client';

import { Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useFormStatus } from 'react-dom';

import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { signInWithGoogle } from '@/lib/auth/actions';
import { AUTH_PATHS, withNext } from '@/lib/auth/paths';
import { publicEnv } from '@/lib/env';
import { cn } from '@/lib/utils';

import { Divider } from './fields';
import { LocaleField } from './locale-field';

/**
 * Provider buttons above the email form (A1, A2, A3). Renders nothing until a provider is
 * switched on in .env.local, so a half-configured provider is never shown to users.
 * Apple joins here in a later slice.
 */
export function SocialSignIn({ next }: { next: string }) {
  const t = useTranslations('auth');
  const { authGoogleEnabled, authPhoneEnabled } = publicEnv;
  if (!authGoogleEnabled && !authPhoneEnabled) return null;

  return (
    <>
      <div className="flex flex-col gap-3">
        {authGoogleEnabled ? (
          <form action={signInWithGoogle}>
            <LocaleField />
            <input type="hidden" name="next" value={next} />
            <GoogleSubmit
              label={t('providers.google')}
              pendingLabel={t('common.working')}
            />
          </form>
        ) : null}
        {authPhoneEnabled ? (
          <Link
            href={withNext(AUTH_PATHS.phone, next)}
            className={cn(buttonVariants({ variant: 'outline' }), 'w-full')}
          >
            <Smartphone aria-hidden />
            {t('providers.phone')}
          </Link>
        ) : null}
      </div>
      <Divider>{t('providers.orWithEmail')}</Divider>
    </>
  );
}

function GoogleSubmit({
  label,
  pendingLabel,
}: {
  label: string;
  pendingLabel: string;
}) {
  const { pending } = useFormStatus();
  return (
    // TODO(brand): add Google's official "G" mark from its sign-in branding guidelines
    // (https://developers.google.com/identity/branding-guidelines) before launch.
    <Button
      type="submit"
      variant="outline"
      className="w-full"
      disabled={pending}
    >
      {pending ? pendingLabel : label}
    </Button>
  );
}
