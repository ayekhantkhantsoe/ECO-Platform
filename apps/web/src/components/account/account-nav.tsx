'use client';

import { useTranslations } from 'next-intl';
import { Suspense } from 'react';

import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/account/profile', key: 'profile' },
  { href: '/account/addresses', key: 'addresses' },
  { href: '/account/orders', key: 'orders' },
  { href: '/account/conversations', key: 'conversations' },
  { href: '/account/group-buys', key: 'groupBuys' },
  { href: '/account/gifts', key: 'gifts' },
  { href: '/account/boards', key: 'boards' },
  { href: '/account/sell', key: 'sell' },
] as const;

/** Account side navigation (U1/U2). Horizontal scroller on phones. */
export function AccountNav() {
  return (
    <Suspense fallback={<AccountNavView pathname={null} />}>
      <ActiveAccountNav />
    </Suspense>
  );
}

function ActiveAccountNav() {
  return <AccountNavView pathname={usePathname()} />;
}

function AccountNavView({ pathname }: { pathname: string | null }) {
  const t = useTranslations('account.nav');
  return (
    <nav
      aria-label={t('label')}
      className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0"
    >
      <p className="mb-2 hidden px-3.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase lg:block">
        {t('label')}
      </p>
      <ul className="flex gap-1 lg:flex-col">
        {ITEMS.map(({ href, key }) => {
          const active = pathname?.startsWith(href) ?? false;
          return (
            <li key={key} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center rounded-md px-3.5 font-medium whitespace-nowrap hover:bg-muted',
                  active && 'border bg-card font-semibold',
                )}
              >
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
