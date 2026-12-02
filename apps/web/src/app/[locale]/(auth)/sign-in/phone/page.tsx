import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthFallback } from '@/components/auth/auth-fallback';
import { PhoneSignInForm } from '@/components/auth/phone-sign-in-form';
import { param, safeNextPath } from '@/lib/auth/paths';
import { publicEnv } from '@/lib/env';
import { notFound } from 'next/navigation';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.phone');
  return { title: t('metaTitle'), robots: { index: false } };
}

type SearchParams = PageProps<'/[locale]/sign-in/phone'>['searchParams'];

/** A5 / A6 — sign in with a phone number and an SMS code. */
export default function Page({
  searchParams,
}: PageProps<'/[locale]/sign-in/phone'>) {
  if (!publicEnv.authPhoneEnabled) notFound();
  return (
    <Suspense fallback={<AuthFallback />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  return <PhoneSignInForm next={safeNextPath(param(query.next))} />;
}
