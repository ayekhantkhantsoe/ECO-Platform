import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { ThreadView } from '@/components/conversations/thread-view';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { param } from '@/lib/auth/paths';
import { getRequest } from '@/lib/conversations/data';

type Props = {
  params: Promise<{ threadId: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('conversations');
  return { title: t('title'), robots: { index: false } };
}

export default async function RequestPage(props: Props) {
  const t = await getTranslations('conversations');
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link
        href="/account/shop/inbox"
        className="text-sm font-semibold text-primary hover:underline"
      >
        {t('back')}
      </Link>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <One {...props} />
      </Suspense>
    </div>
  );
}

async function One({ params, searchParams }: Props) {
  await connection();
  const { threadId } = await params;
  const query = await searchParams;
  let thread;
  try {
    thread = await getRequest('shop', threadId);
  } catch (error) {
    if (error instanceof ApiError && [400, 403, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }
  return <ThreadView side="shop" thread={thread} error={param(query.error)} />;
}
