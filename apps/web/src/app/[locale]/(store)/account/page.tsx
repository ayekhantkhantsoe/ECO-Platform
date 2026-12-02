import { Suspense } from 'react';

import { AccountSummary } from '@/components/auth/account-summary';
import { PagePlaceholder } from '@/components/layout/page-placeholder';

export default function AccountPage() {
  return (
    <>
      <PagePlaceholder titleKey="account" specRef="§2 sitemap" />
      <Suspense fallback={<div className="h-20 rounded-xl bg-muted" />}>
        <AccountSummary />
      </Suspense>
    </>
  );
}
