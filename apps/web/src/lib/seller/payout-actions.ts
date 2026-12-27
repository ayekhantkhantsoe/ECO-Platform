'use server';

import { DEFAULT_LOCALE, isLocale } from '@eco/shared';
import { redirect as redirectOut } from 'next/navigation';

import { redirect } from '@/i18n/navigation';
import { apiAsUser } from '@/lib/api-server';

/** Seller: go to the provider's pages to set up (or finish) the payout account. */
export async function startPayoutSetup(formData: FormData): Promise<void> {
  const value = formData.get('locale');
  const locale =
    typeof value === 'string' && isLocale(value) ? value : DEFAULT_LOCALE;
  let url: string | undefined;
  try {
    ({ url } = await apiAsUser<{ url: string }>(
      '/seller/shop/payouts/onboarding',
      { method: 'POST', body: JSON.stringify({ locale }) },
    ));
  } catch {
    url = undefined;
  }
  if (!url) redirect({ href: '/account/shop/payouts?error=1', locale });
  else redirectOut(url);
}
