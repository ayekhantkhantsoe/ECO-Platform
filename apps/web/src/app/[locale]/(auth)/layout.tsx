import { useTranslations } from 'next-intl';
import { Suspense } from 'react';

import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { SkipLink } from '@/components/layout/skip-link';
import { Link } from '@/i18n/navigation';

/**
 * Sign-in shell: brand + language only. No bottom navigation or search, so the one
 * task on screen is getting back to what the user was doing.
 */
export default function AuthLayout({ children }: LayoutProps<'/[locale]'>) {
  const tc = useTranslations('common');
  return (
    <>
      <SkipLink />
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 md:px-6 lg:h-20 lg:px-10">
          <Link href="/" className="text-xl font-semibold tracking-tight">
            {tc('brand')}
          </Link>
          <Suspense fallback={<div className="h-10 w-28" />}>
            <LocaleSwitcher />
          </Suspense>
        </div>
      </header>
      <main id="main" className="px-4 py-8 md:py-14">
        <div className="mx-auto w-full max-w-md md:rounded-xl md:border md:bg-card md:p-9">
          {children}
        </div>
      </main>
    </>
  );
}
