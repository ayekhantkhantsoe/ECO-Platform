'use server';

import { DEFAULT_LOCALE, isLocale, parseMajor, type Locale } from '@eco/shared';

import { redirect } from '@/i18n/navigation';
import { apiAsUser, errorCode } from '@/lib/api-server';

// The API decides who may do what and when; these actions pass the form on.

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function formLocale(formData: FormData): Locale {
  const value = text(formData, 'locale');
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** "12.50" → 1250; null when empty, NaN when it isn't a plain amount. */
function amount(value: string): number | null {
  if (!value) return null;
  try {
    return parseMajor(value).amountMinor;
  } catch {
    return Number.NaN;
  }
}

const KNOWN = [
  'UNAVAILABLE',
  'OWN_PRODUCT',
  'MIXED_SHOPS',
  'TOO_MANY',
  'CLOSED',
  'ALREADY_ACCEPTED',
  'QUOTE_UNAVAILABLE',
  'NOT_DELIVERABLE',
  'BELOW_MINIMUM',
];

/** Sends the request, then returns to `page`, with the reason if it was refused. */
async function send(
  path: string,
  body: unknown,
  page: string,
  locale: Locale,
): Promise<void> {
  let failure: string | undefined;
  await apiAsUser(path, { method: 'POST', body: JSON.stringify(body) }).catch(
    (error: unknown) => {
      const code = errorCode(error) ?? '';
      failure = KNOWN.includes(code) ? code : 'failed';
    },
  );
  const join = page.includes('?') ? '&' : '?';
  redirect({
    href: failure ? `${page}${join}error=${failure}` : page,
    locale,
  });
}

export async function createRequest(formData: FormData): Promise<void> {
  const locale = formLocale(formData);
  const back = `/account/conversations/new?${text(formData, 'query')}`;
  const items = [...formData.entries()]
    .filter(([key]) => key.startsWith('qty_'))
    .map(([key, value]) => ({
      variantId: key.slice(4),
      quantity: Number(value),
    }));
  const message = text(formData, 'message');
  const proposalMinor = amount(text(formData, 'proposal'));
  let id: string | undefined;
  let failure = 'failed';
  if (message && !Number.isNaN(proposalMinor)) {
    await apiAsUser<{ id: string }>('/conversations', {
      method: 'POST',
      body: JSON.stringify({
        type: text(formData, 'type'),
        items,
        proposalMinor,
        message,
      }),
    })
      .then((thread) => {
        id = thread.id;
      })
      .catch((error: unknown) => {
        const code = errorCode(error) ?? '';
        if (KNOWN.includes(code)) failure = code;
      });
  }
  redirect({
    href: id ? `/account/conversations/${id}` : `${back}&error=${failure}`,
    locale,
  });
}

export async function sendRequestMessage(formData: FormData): Promise<void> {
  const locale = formLocale(formData);
  const id = encodeURIComponent(text(formData, 'id'));
  const shop = text(formData, 'side') === 'shop';
  const page = shop
    ? `/account/shop/inbox/${id}`
    : `/account/conversations/${id}`;
  const body = text(formData, 'body');
  const proposalMinor = shop ? null : amount(text(formData, 'proposal'));
  if (!body || Number.isNaN(proposalMinor)) {
    redirect({ href: `${page}?error=failed`, locale });
  }
  await send(
    `${shop ? '/seller' : ''}/conversations/${id}/messages`,
    { body, proposalMinor },
    page,
    locale,
  );
}

export async function sendQuote(formData: FormData): Promise<void> {
  const locale = formLocale(formData);
  const id = encodeURIComponent(text(formData, 'id'));
  const page = `/account/shop/inbox/${id}`;
  const unitPricesMinor = formData
    .getAll('unit')
    .map((v) => amount(String(v).trim()) ?? Number.NaN);
  const deliveryMinor = amount(text(formData, 'delivery')) ?? 0;
  if ([...unitPricesMinor, deliveryMinor].some(Number.isNaN)) {
    redirect({ href: `${page}?error=failed`, locale });
  }
  await send(
    `/seller/conversations/${id}/quotes`,
    { unitPricesMinor, deliveryMinor, note: text(formData, 'note') },
    page,
    locale,
  );
}

export async function acceptQuote(formData: FormData): Promise<void> {
  const locale = formLocale(formData);
  const id = encodeURIComponent(text(formData, 'id'));
  const version = Number(text(formData, 'version'));
  let orderId: string | undefined;
  let failure = 'failed';
  await apiAsUser<{ orderId: string }>(
    `/conversations/${id}/quotes/${version}/accept`,
    {
      method: 'POST',
      body: JSON.stringify({ addressId: text(formData, 'addressId') }),
    },
  )
    .then((result) => {
      orderId = result.orderId;
    })
    .catch((error: unknown) => {
      const code = errorCode(error) ?? '';
      if (KNOWN.includes(code)) failure = code;
    });
  redirect({
    href: orderId
      ? `/checkout/pay/${orderId}`
      : `/account/conversations/${id}?error=${failure}`,
    locale,
  });
}

export async function closeRequest(formData: FormData): Promise<void> {
  const locale = formLocale(formData);
  const id = encodeURIComponent(text(formData, 'id'));
  await send(
    `/conversations/${id}/close`,
    {},
    `/account/conversations/${id}`,
    locale,
  );
}
