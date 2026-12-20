import { connection } from 'next/server';
import { Suspense } from 'react';

import { AccountNav } from '@/components/account/account-nav';
import { getProfile } from '@/lib/account/data';

/** Account area (U1/U2): side navigation on desktop, a scrolling tab row on phones. */
export default function AccountLayout({
  children,
}: LayoutProps<'/[locale]/account'>) {
  return (
    <div className="flex flex-col gap-6 py-6 lg:flex-row lg:gap-10 lg:py-8">
      <aside className="lg:w-60 lg:shrink-0">
        {/* Whether to show "My shop" depends on who is signed in, so it streams in. */}
        <Suspense fallback={<AccountNav />}>
          <SellerAwareNav />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

async function SellerAwareNav() {
  await connection();
  let isSeller = false;
  try {
    isSeller = (await getProfile()).role === 'SELLER';
  } catch {
    // Signed out or the API is down: show the plain menu; each page handles its own errors.
  }
  return <AccountNav isSeller={isSeller} />;
}
