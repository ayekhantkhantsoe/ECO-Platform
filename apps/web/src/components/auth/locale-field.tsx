'use client';

import { useLocale } from 'next-intl';

/**
 * Sends the current locale with an auth form. Server Actions can't read it from
 * next-intl (it comes from `next/root-params`, which only works while rendering a route).
 */
export function LocaleField() {
  return <input type="hidden" name="locale" value={useLocale()} />;
}
