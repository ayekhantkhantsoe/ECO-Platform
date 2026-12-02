import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthFallback } from '@/components/auth/auth-fallback';
import { SignUpForm } from '@/components/auth/sign-up-form';
import { param, safeNextPath } from '@/lib/auth/paths';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.signUp');
  return { title: t('metaTitle'), robots: { index: false } };
}

type SearchParams = PageProps<'/[locale]/sign-up'>['searchParams'];

/** A3 — create an account. */
export default function Page({ searchParams }: PageProps<'/[locale]/sign-up'>) {
  // Reading the URL is request-time data, so it streams in behind the boundary.
  return (
    <Suspense fallback={<AuthFallback />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  return <SignUpForm next={safeNextPath(param(query.next))} />;
}
