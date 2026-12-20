'use client';

import type { ComponentProps, ReactNode } from 'react';
import { Suspense } from 'react';

import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

type Props = {
  href: ComponentProps<typeof Link>['href'];
  /** Path prefixes (without locale) that count as "being here", e.g. Shop also covers /category. */
  match: readonly string[];
  className?: string;
  activeClassName: string;
  children: ReactNode;
};

/**
 * A nav link that shows where you are: `aria-current="page"` plus `activeClassName`.
 * The current path is runtime data, so it streams in; the prerendered fallback is the same
 * link without the marker (same pattern as the mobile bottom nav).
 */
export function NavLink(props: Props) {
  return (
    <Suspense fallback={<NavLinkView {...props} pathname={null} />}>
      <ActiveNavLink {...props} />
    </Suspense>
  );
}

function ActiveNavLink(props: Props) {
  return <NavLinkView {...props} pathname={usePathname()} />;
}

function NavLinkView({
  href,
  match,
  className,
  activeClassName,
  children,
  pathname,
}: Props & { pathname: string | null }) {
  const active =
    pathname !== null &&
    match.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(className, active && activeClassName)}
    >
      {children}
    </Link>
  );
}
