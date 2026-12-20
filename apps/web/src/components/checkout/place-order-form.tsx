'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useActionState } from 'react';

import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { placeOrder, type PlaceOrderState } from '@/lib/orders/actions';

/** The "Place order" step. Repeating a click re-sends the same idempotency key, so no double orders. */
export type AddressChoice = {
  id: string;
  title: string;
  recipient: string;
  lines: string[];
  phone: string;
  deliverable: boolean;
};

export function PlaceOrderForm({
  addresses,
  selectedId,
  expectedTotalMinor,
  idempotencyKey,
  totalLabel,
  disabled,
}: {
  addresses: AddressChoice[];
  /** Address ticked at first: the default one, else the first that can be delivered to. */
  selectedId: string | null;
  expectedTotalMinor: number;
  idempotencyKey: string;
  totalLabel: string;
  disabled: boolean;
}) {
  const t = useTranslations('checkout');
  const locale = useLocale();
  const [state, action, pending] = useActionState<PlaceOrderState, FormData>(
    placeOrder,
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-lg font-semibold">{t('address')}</legend>
        {addresses.map((a) => (
          <label
            key={a.id}
            className={`flex gap-3 rounded-xl border bg-card p-4 ${a.deliverable ? 'cursor-pointer' : 'opacity-60'}`}
          >
            <input
              type="radio"
              name="addressId"
              value={a.id}
              defaultChecked={a.id === selectedId}
              disabled={!a.deliverable}
              className="mt-1"
            />
            <span className="leading-relaxed">
              <span className="block font-semibold">{a.title}</span>
              <span className="block">{a.recipient}</span>
              {a.lines.map((line, index) => (
                <span key={`${index}-${line}`} className="block">
                  <bdi>{line}</bdi>
                </span>
              ))}
              <span className="block text-muted-foreground" dir="ltr">
                {a.phone}
              </span>
              {!a.deliverable ? (
                <span className="block text-sm text-destructive">
                  {t('noDelivery')}
                </span>
              ) : null}
            </span>
          </label>
        ))}
        <Button asChild variant="outline" size="compact" className="self-start">
          <Link href="/account/addresses/new">{t('addAddress')}</Link>
        </Button>
      </fieldset>
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input
        type="hidden"
        name="expectedTotalMinor"
        value={expectedTotalMinor}
      />
      {state.error ? (
        <FormMessage tone="error">{t(`errors.${state.error}`)}</FormMessage>
      ) : null}
      <Button type="submit" disabled={disabled || pending}>
        {pending ? t('placing') : t('place', { total: totalLabel })}
      </Button>
      <p className="text-sm text-muted-foreground">{t('terms')}</p>
    </form>
  );
}
