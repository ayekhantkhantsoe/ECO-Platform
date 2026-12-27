'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

import { usePathname } from '@/i18n/navigation';

type Props = { placeholder: string; className: string };

/** The header search box, which keeps showing what was searched for on the results page. */
export function HeaderSearchInput(props: Props) {
  return (
    <Suspense fallback={<input name="q" type="search" {...props} />}>
      <FilledInput {...props} />
    </Suspense>
  );
}

function FilledInput(props: Props) {
  const pathname = usePathname();
  const params = useSearchParams();
  const query = pathname === '/search' ? (params.get('q') ?? '') : '';
  // The key resets the box when the address changes (back button, new search).
  return (
    <input key={query} name="q" type="search" defaultValue={query} {...props} />
  );
}
