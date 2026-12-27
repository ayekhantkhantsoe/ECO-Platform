import { getLocale, getTranslations } from 'next-intl/server';
import { connection } from 'next/server';

import { FormMessage } from '@/components/auth/fields';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { getRequests, type Side } from '@/lib/conversations/data';
import { formatDate } from '@/lib/localized';

const BASE: Record<Side, string> = {
  customer: '/account/conversations',
  shop: '/account/shop/inbox',
  admin: '/admin/inbox',
};

/** The same list for the customer, the shop and staff; only who is named differs. */
export async function RequestList({ side }: { side: Side }) {
  await connection();
  const t = await getTranslations('conversations');
  const locale = await getLocale();

  let rows;
  try {
    rows = await getRequests(side);
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return <FormMessage tone="info">{t('noShop')}</FormMessage>;
    }
    throw error;
  }
  if (rows.length === 0) {
    return <p className="text-muted-foreground">{t(`empty.${side}`)}</p>;
  }
  return (
    <ul className="flex flex-col divide-y rounded-xl border bg-card">
      {rows.map((r) => (
        <li key={r.id}>
          <Link
            href={`${BASE[side]}/${r.id}`}
            className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-muted"
          >
            <span className="flex flex-col">
              <span className="font-semibold">
                {t(`types.${r.type}`)} · <bdi>{r.number}</bdi>
              </span>
              <span className="text-sm text-muted-foreground">
                <bdi>
                  {side === 'customer'
                    ? r.shopName
                    : side === 'shop'
                      ? (r.customerName ?? t('customer'))
                      : `${r.customerName ?? t('customer')} → ${r.shopName}`}
                </bdi>{' '}
                · {formatDate(r.updatedAt, locale)}
              </span>
            </span>
            <span className="rounded-full border px-3 py-1 text-sm">
              {t(`status.${r.status}`)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
