import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';

import { Button } from '@/components/ui/button';
import { signOut } from '@/lib/auth/actions';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Who is signed in, plus Sign out. Reads the session, so render it inside <Suspense>.
 * The proxy already sent signed-out visitors to /sign-in before this renders.
 */
export async function AccountSummary() {
  // Per-request (reads the session cookie). Declared first so nothing below, such as
  // timestamps inside the Supabase client, runs during prerendering.
  await connection();
  const t = await getTranslations('auth.account');
  const locale = await getLocale();
  if (!isSupabaseConfigured) return null;

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) return null;

  const name =
    (typeof claims.user_metadata?.full_name === 'string' &&
      claims.user_metadata.full_name) ||
    claims.email ||
    (claims.phone ? `+${claims.phone}` : '');

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
      <p>
        {t.rich('signedInAs', {
          name: () => (
            <bdi className="font-semibold" dir="auto">
              {name}
            </bdi>
          ),
        })}
      </p>
      <form action={signOut}>
        <input type="hidden" name="locale" value={locale} />
        <Button type="submit" variant="outline" size="compact">
          {t('signOut')}
        </Button>
      </form>
    </div>
  );
}
