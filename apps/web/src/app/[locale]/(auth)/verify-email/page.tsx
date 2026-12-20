import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthFallback } from '@/components/auth/auth-fallback';
import { VerifyEmail } from '@/components/auth/verify-email';
import { param, safeNextPath } from '@/lib/auth/paths';
import { isEmail } from '@/lib/auth/validation';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.verify');
  return { title: t('metaTitle'), robots: { index: false } };
}

type SearchParams = PageProps<'/[locale]/verify-email'>['searchParams'];

/** A4 — check your email. */
export default function Page({
  searchParams,
}: PageProps<'/[locale]/verify-email'>) {
  // Reading the URL is request-time data, so it streams in behind the boundary.
  return (
    <Suspense fallback={<AuthFallback />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const email = param(query.email)?.trim() ?? '';
  return (
    <VerifyEmail
      email={isEmail(email) ? email : ''}
      next={safeNextPath(param(query.next))}
    />
  );
}
