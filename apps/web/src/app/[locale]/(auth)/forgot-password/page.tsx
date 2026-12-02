import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthFallback } from '@/components/auth/auth-fallback';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';
import { param } from '@/lib/auth/paths';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.forgot');
  return { title: t('metaTitle'), robots: { index: false } };
}

type SearchParams = PageProps<'/[locale]/forgot-password'>['searchParams'];

/** A7 — forgot password. */
export default function Page({
  searchParams,
}: PageProps<'/[locale]/forgot-password'>) {
  // Reading the URL is request-time data, so it streams in behind the boundary.
  return (
    <Suspense fallback={<AuthFallback />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  return <ForgotPasswordForm linkError={param(query.error) === 'link'} />;
}
