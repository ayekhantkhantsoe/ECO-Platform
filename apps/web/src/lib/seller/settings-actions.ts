'use server';

import { DEFAULT_LOCALE, isLocale, parseMajor } from '@eco/shared';

import { redirect } from '@/i18n/navigation';
import { apiAsUser } from '@/lib/api-server';

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/** "12.50" → 1250 fils; null when it isn't a plain amount. */
function minor(value: string): number | null {
  try {
    return parseMajor(value).amountMinor;
  } catch {
    return null;
  }
}

/** Seller: my delivery fee and free-delivery threshold. The API checks the limits. */
export async function saveShopSettings(formData: FormData): Promise<void> {
  const value = text(formData, 'locale');
  const locale = isLocale(value) ? value : DEFAULT_LOCALE;
  const fee = minor(text(formData, 'fee'));
  const overText = text(formData, 'freeOver');
  const over = overText ? minor(overText) : null;

  let saved = fee !== null && (!overText || over !== null);
  if (saved) {
    await apiAsUser('/seller/shop/settings', {
      method: 'PUT',
      body: JSON.stringify({
        deliveryFeeMinor: fee,
        freeDeliveryOverMinor: over,
      }),
    }).catch(() => {
      saved = false;
    });
  }
  redirect({
    href: `/account/shop/settings?${saved ? 'saved=1' : 'error=1'}`,
    locale,
  });
}
