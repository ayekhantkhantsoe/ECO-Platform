import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthFallback } from '@/components/auth/auth-fallback';
import { SignInForm } from '@/components/auth/sign-in-form';
import { param, safeNextPath } from '@/lib/auth/paths';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.signIn');
  return { title: t('metaTitle'), robots: { index: false } };
}

type SearchParams = PageProps<'/[locale]/sign-in'>['searchParams'];

/** A1 / A2 — sign in (the checkout gate when ?reason=checkout). */
export default function Page({ searchParams }: PageProps<'/[locale]/sign-in'>) {
  // Reading the URL is request-time data, so it streams in behind the boundary.
  return (
    <Suspense fallback={<AuthFallback />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  return (
    <SignInForm
      next={safeNextPath(param(query.next))}
      isCheckoutGate={param(query.reason) === 'checkout'}
      linkError={param(query.error) === 'link'}
      oauthError={param(query.error) === 'oauth'}
    />
  );
}
