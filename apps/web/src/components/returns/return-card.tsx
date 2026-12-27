import type { ReturnView } from '@eco/shared';
import { getLocale, getTranslations } from 'next-intl/server';

import { ProductImage } from '@/components/product/product-image';
import { formatDate, formatPrice, optionText, pickText } from '@/lib/localized';

/** One return request: status, what is coming back, the money, and every note written so far. */
export async function ReturnCard({
  value,
  view = 'customer',
}: {
  value: ReturnView;
  view?: 'customer' | 'seller' | 'staff';
}) {
  const t = await getTranslations('returns');
  const locale = await getLocale();
  const money = (amountMinor: number) =>
    formatPrice({ amountMinor, currency: value.currency }, locale);

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">
            {t('number', { number: value.number })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('forOrder', {
              order: value.order.number,
              shop: value.shop.name,
            })}{' '}
            · {formatDate(value.createdAt, locale)}
          </p>
          {view !== 'customer' ? (
            <p className="text-sm text-muted-foreground">
              {value.customer.fullName ?? value.customer.email}
            </p>
          ) : null}
        </div>
        <p className="rounded-full bg-muted px-3 py-1 text-sm font-semibold">
          {t(`statuses.${value.status}`)}
        </p>
      </div>

      <ul className="flex flex-col gap-2">
        {value.items.map((i) => (
          <li key={i.orderItemId} className="flex items-center gap-3 text-sm">
            <ProductImage
              image={i.imageUrl ? { url: i.imageUrl } : null}
              name={pickText(i.name, locale)}
              sizes="48px"
              className="size-12 shrink-0"
            />
            <span>
              <span className="font-medium">{pickText(i.name, locale)}</span>
              {optionText(i.options)
                ? ` · ${optionText(i.options)}`
                : ''} × {i.quantity}
            </span>
          </li>
        ))}
      </ul>

      <dl className="flex flex-col gap-1 text-sm">
        <div>
          <dt className="inline text-muted-foreground">{t('reason')}: </dt>
          <dd className="inline font-medium">{t(`reasons.${value.reason}`)}</dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">{t('shipping')}: </dt>
          <dd className="inline">
            {t(`shippingBy.${value.returnShippingBy}`)}
          </dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">{t('refund')}: </dt>
          <dd className="inline font-semibold">{money(value.refundMinor)}</dd>
        </div>
      </dl>

      <Note label={t('customerNote')} text={value.note} />
      <Note label={t('sellerNote')} text={value.sellerNote} />
      <Note label={t('disputeNote')} text={value.disputeNote} />
      <Note label={t('staffNote')} text={value.staffNote} />

      {value.status === 'REFUNDED' ? (
        <p className="text-sm font-medium text-success">
          {value.refundedToCard ? t('refundedToCard') : t('refundedNoCard')}
          {view !== 'customer' && value.restocked ? ` · ${t('restocked')}` : ''}
          {value.refundedAt ? ` · ${formatDate(value.refundedAt, locale)}` : ''}
        </p>
      ) : null}
    </section>
  );
}

function Note({ label, text }: { label: string; text: string | null }) {
  if (!text) return null;
  return (
    <p className="rounded-lg bg-muted px-3 py-2 text-sm">
      <span className="font-semibold">{label}: </span>
      {text}
    </p>
  );
}
