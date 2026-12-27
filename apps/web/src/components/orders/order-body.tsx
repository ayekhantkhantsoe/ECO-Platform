import { addressLines, type OrderView } from '@eco/shared';
import { getLocale, getTranslations } from 'next-intl/server';

import { ShopLines } from '@/components/checkout/order-summary';
import { Link } from '@/i18n/navigation';
import { countryName, formatDate, formatPrice } from '@/lib/localized';

/**
 * Everything below an order's header: each shop's part with its delivery status, the delivery
 * address and the totals. Shared by the customer's receipt and the staff view of an order.
 */
export async function OrderBody({
  order,
  canReturn = false,
}: {
  order: OrderView;
  /** The customer's own receipt links to "Request a return"; the staff view does not. */
  canReturn?: boolean;
}) {
  const t = await getTranslations('orders');
  const locale = await getLocale();
  const money = (amountMinor: number) =>
    formatPrice({ amountMinor, currency: order.currency }, locale);

  return (
    <>
      {order.shopOrders.map((s) => (
        <div key={s.id} className="flex flex-col gap-2">
          <p>
            <span className="text-muted-foreground">{t('fulfillment')}: </span>
            <strong>{t(`fulfillmentStatuses.${s.fulfillmentStatus}`)}</strong>
          </p>
          {s.cancelReason ? (
            <p className="text-sm">
              {t('shopCancelled', { reason: s.cancelReason })}
            </p>
          ) : null}
          <ShopLines
            shopName={s.shop.name}
            lines={s.items.map((i) => ({ ...i, key: i.id }))}
            subtotalMinor={s.subtotalMinor}
            deliveryMinor={s.deliveryMinor}
            currency={order.currency}
            locale={locale}
          />
          {canReturn && s.returnableUntil ? (
            <p className="text-sm">
              <Link
                href={`/account/returns/new/${s.id}`}
                className="font-semibold text-primary hover:underline"
              >
                {t('requestReturn')}
              </Link>{' '}
              <span className="text-muted-foreground">
                {t('returnUntil', {
                  date: formatDate(s.returnableUntil, locale),
                })}
              </span>
            </p>
          ) : null}
        </div>
      ))}

      <section className="flex flex-col gap-1 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{t('deliveryAddress')}</h2>
        <address className="leading-relaxed not-italic">
          {order.address.recipient}
          {addressLines(order.address).map((line, index) => (
            <span key={`${index}-${line}`} className="block">
              <bdi>{line}</bdi>
            </span>
          ))}
          <span className="block">
            {countryName(order.address.countryCode, locale)}
          </span>
          <span className="block text-muted-foreground" dir="ltr">
            {order.address.phone}
          </span>
        </address>
      </section>

      <dl className="flex flex-col gap-1 rounded-xl border bg-card p-4">
        <div className="flex justify-between text-sm">
          <dt>{t('subtotal')}</dt>
          <dd>{money(order.subtotalMinor)}</dd>
        </div>
        <div className="flex justify-between text-sm">
          <dt>{t('delivery')}</dt>
          <dd>{money(order.deliveryMinor)}</dd>
        </div>
        <div className="flex justify-between border-t pt-2 text-lg font-semibold">
          <dt>{t('total')}</dt>
          <dd>{money(order.totalMinor)}</dd>
        </div>
        <p className="text-sm text-muted-foreground">
          {t('vat', { amount: money(order.vatMinor) })}
        </p>
      </dl>
    </>
  );
}
