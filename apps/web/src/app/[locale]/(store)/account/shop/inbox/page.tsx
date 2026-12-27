import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { RequestList } from '@/components/conversations/request-list';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('conversations');
  return { title: t('inboxTitle'), robots: { index: false } };
}

export default async function ShopInboxPage() {
  const t = await getTranslations('conversations');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold">
          {t('inboxTitle')}
        </h1>
        <Button asChild variant="outline">
          <Link href="/account/shop">{t('backToShop')}</Link>
        </Button>
      </div>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <RequestList side="shop" />
      </Suspense>
    </div>
  );
}
