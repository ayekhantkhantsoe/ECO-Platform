import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import {
  AdminMobileNav,
  AdminSidebar,
} from '@/components/layout/admin-sidebar';
import { SkipLink } from '@/components/layout/skip-link';
import { getProfile } from '@/lib/account/data';
import { ApiError } from '@/lib/api-client';

/**
 * Staff shell (spec §2 "Admin sitemap"). Separate from the customer shell.
 * Only STAFF and ADMIN get in; everyone else sees a plain 404 so the area isn't advertised.
 * This is a convenience, not the security boundary: the API must enforce permissions on
 * every /admin endpoint (`@Roles('STAFF', 'ADMIN')`) regardless of what the UI hides.
 */
export default function AdminLayout({
  children,
}: LayoutProps<'/[locale]/admin'>) {
  return (
    <>
      <SkipLink />
      <div className="flex min-h-dvh">
        <AdminSidebar />
        <main id="main" className="min-w-0 flex-1 px-4 py-6 md:px-6 lg:px-10">
          <AdminMobileNav />
          <Suspense fallback={null}>
            <StaffOnly>{children}</StaffOnly>
          </Suspense>
        </main>
      </div>
    </>
  );
}

async function StaffOnly({ children }: { children: React.ReactNode }) {
  await connection();
  try {
    const { role } = await getProfile();
    if (role !== 'STAFF' && role !== 'ADMIN') notFound();
  } catch (error) {
    if (error instanceof ApiError) notFound();
    throw error;
  }
  return children;
}
