import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { getAuditLog } from '@/lib/admin/reports';
import { formatDate } from '@/lib/localized';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('adminAudit'), robots: { index: false } };
}

export default async function AdminAuditPage() {
  const t = await getTranslations('pages');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold">{t('adminAudit')}</h1>
      <Suspense
        fallback={
          <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted" />
        }
      >
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const t = await getTranslations('admin.audit');
  const locale = await getLocale();
  const entries = await getAuditLog();
  if (entries.length === 0) {
    return <p className="text-muted-foreground">{t('empty')}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {entries.map((e) => (
        <li key={e.id} className="rounded-xl border bg-card p-4 text-sm">
          <p className="font-semibold">{e.action}</p>
          <p className="text-muted-foreground">
            {e.actorEmail} · {formatDate(e.createdAt, locale)} · {e.targetType}{' '}
            <span dir="ltr">{e.targetId}</span>
          </p>
          {e.detail ? <p>{e.detail}</p> : null}
        </li>
      ))}
    </ul>
  );
}
