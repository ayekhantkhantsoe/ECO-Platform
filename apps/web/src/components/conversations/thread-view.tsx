import {
  money,
  type QuoteView,
  type RequestedItem,
  type RequestView,
  type SavedAddressRef,
} from '@eco/shared';
import { getLocale, getTranslations } from 'next-intl/server';

import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import {
  acceptQuote,
  closeRequest,
  sendQuote,
  sendRequestMessage,
} from '@/lib/conversations/actions';
import type { Side } from '@/lib/conversations/data';
import { formatPrice, optionText, pickText } from '@/lib/localized';

const FIELD =
  'h-11 w-full max-w-xs rounded-md border border-input bg-card px-3 text-sm';
const AREA = 'w-full rounded-md border border-input bg-card p-3 text-sm';

type Props = {
  side: Side;
  thread: RequestView;
  error?: string;
  /** The customer's addresses, for accepting. */
  addresses?: SavedAddressRef[];
};

/** Spec S4: the current quote first, then the history, then the composer. */
export async function ThreadView({ side, thread, error, addresses }: Props) {
  const t = await getTranslations('conversations');
  const locale = await getLocale();
  const price = (minor: number) => formatPrice(money(minor, 'AED'), locale);
  /** Absolute time with its zone: an offer must say exactly when it ends. */
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE-u-nu-latn' : 'en-AE', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Dubai',
    }).format(new Date(iso)) + ' (UTC+4)';

  const current = thread.quotes.at(-1);
  const older = thread.quotes.slice(0, -1).reverse();
  const closed = thread.status === 'CLOSED';
  const accepted = current?.status === 'ACCEPTED' || current?.status === 'PAID';
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={thread.id} />
    </>
  );

  const itemList = (items: (RequestedItem & { unitPriceMinor?: number })[]) => (
    <ul className="flex flex-col gap-2 text-sm">
      {items.map((i) => (
        <li key={i.variantId} className="flex flex-wrap justify-between gap-2">
          <span>
            <Link
              href={`/product/${i.productSlug}`}
              className="underline-offset-4 hover:underline"
            >
              <bdi>{pickText(i.name, locale)}</bdi>
            </Link>{' '}
            <span className="text-muted-foreground">
              <bdi>{optionText(i.options)}</bdi> × {i.quantity}
            </span>
          </span>
          <span className="tabular-nums">
            {i.unitPriceMinor === undefined ? (
              <bdi>{price(i.listPriceMinor)}</bdi>
            ) : (
              <>
                <s className="text-muted-foreground">
                  <bdi>{price(i.listPriceMinor)}</bdi>
                </s>{' '}
                <bdi>{price(i.unitPriceMinor)}</bdi>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );

  const quoteBody = (q: QuoteView) => (
    <>
      {itemList(q.items)}
      <p className="flex justify-between text-sm">
        <span>{t('delivery')}</span>
        <bdi>{price(q.deliveryMinor)}</bdi>
      </p>
      <p className="flex justify-between border-t pt-2 font-semibold">
        <span>{t('total')}</span>
        <bdi>{price(q.totalMinor)}</bdi>
      </p>
      {q.note ? (
        <p className="text-sm whitespace-pre-wrap" dir="auto">
          {q.note}
        </p>
      ) : null}
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-9 font-semibold">
          {t(`types.${thread.type}`)} · <bdi>{thread.number}</bdi>
        </h1>
        <p className="text-muted-foreground">
          <bdi>
            {side === 'shop'
              ? (thread.customerName ?? t('customer'))
              : thread.shopName}
          </bdi>{' '}
          · {t(`status.${thread.status}`)}
        </p>
      </div>

      {error ? (
        <FormMessage tone="error">{t(errorKey(error))}</FormMessage>
      ) : null}

      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{t('asked')}</h2>
        {itemList(thread.items)}
      </section>

      {current ? (
        <section className="flex flex-col gap-3 rounded-xl border-2 border-foreground bg-card p-4">
          <h2 className="font-semibold">
            {t('quoteTitle', { version: current.version })} ·{' '}
            {t(`quoteStatus.${current.status}`)}
          </h2>
          {quoteBody(current)}
          {current.status === 'SENT' ? (
            <p className="text-sm">
              {t('expires', { date: when(current.expiresAt) })}
            </p>
          ) : null}

          {side === 'customer' && current.status === 'SENT' ? (
            addresses?.length ? (
              <form action={acceptQuote} className="flex flex-col gap-3">
                {hidden}
                <input type="hidden" name="version" value={current.version} />
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-semibold">{t('deliverTo')}</span>
                  <select name="addressId" className={FIELD}>
                    {addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-sm text-muted-foreground">
                  {t('acceptHelp')}
                </p>
                <div>
                  <Button type="submit">
                    {t('accept', { total: price(current.totalMinor) })}
                  </Button>
                </div>
              </form>
            ) : (
              <p className="text-sm">
                <Link
                  href="/account/addresses/new"
                  className="font-semibold text-primary underline"
                >
                  {t('addAddress')}
                </Link>
              </p>
            )
          ) : null}

          {side === 'customer' && accepted && current.orderId ? (
            <div>
              <Button asChild>
                <Link href={`/account/orders/${current.orderId}`}>
                  {t('viewOrder')}
                </Link>
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      {older.length ? (
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">
            {t('history', { count: older.length })}
          </summary>
          {older.map((q) => (
            <div
              key={q.version}
              className="mt-4 flex flex-col gap-2 opacity-80"
            >
              <h3 className="font-semibold">
                {t('quoteTitle', { version: q.version })} ·{' '}
                {t(`quoteStatus.${q.status}`)}
              </h3>
              {quoteBody(q)}
            </div>
          ))}
        </details>
      ) : null}

      <ol className="flex flex-col gap-3" aria-label={t('messages')}>
        {thread.messages.map((m) => (
          <li
            key={m.id}
            className={`max-w-[85%] rounded-xl border p-3 text-sm ${
              m.from === 'SHOP' ? 'self-start bg-card' : 'self-end bg-muted'
            }`}
          >
            <p className="font-semibold">
              {m.from === 'SHOP' ? (
                <bdi>{thread.shopName}</bdi>
              ) : (
                <bdi>{thread.customerName ?? t('customer')}</bdi>
              )}
            </p>
            {m.proposalMinor !== null ? (
              <p className="font-semibold">
                {t('proposed', { amount: price(m.proposalMinor) })}
              </p>
            ) : null}
            <p className="whitespace-pre-wrap" dir="auto">
              {m.body}
            </p>
            <p className="text-muted-foreground">{when(m.createdAt)}</p>
          </li>
        ))}
      </ol>

      {side !== 'admin' && !closed ? (
        <form action={sendRequestMessage} className="flex flex-col gap-3">
          {hidden}
          <input type="hidden" name="side" value={side} />
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-semibold">{t('message')}</span>
            <textarea
              name="body"
              required
              maxLength={1000}
              rows={3}
              className={AREA}
              dir="auto"
            />
          </label>
          {side === 'customer' && !accepted ? (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-semibold">{t('counter')}</span>
              <input
                name="proposal"
                type="number"
                min={0.01}
                step="0.01"
                className={FIELD}
                dir="ltr"
              />
              <span className="text-muted-foreground">{t('counterHelp')}</span>
            </label>
          ) : null}
          <div>
            <Button type="submit" variant="outline">
              {t('send')}
            </Button>
          </div>
        </form>
      ) : null}

      {side === 'shop' && !closed && !accepted ? (
        <form
          action={sendQuote}
          className="flex flex-col gap-3 rounded-xl border p-4"
        >
          {hidden}
          <h2 className="font-semibold">{t('newQuote')}</h2>
          {thread.items.map((i) => (
            <label key={i.variantId} className="flex flex-col gap-1 text-sm">
              <span>
                {t('unitPrice')}: <bdi>{pickText(i.name, locale)}</bdi> ×{' '}
                {i.quantity}
              </span>
              <input
                name="unit"
                type="number"
                required
                min={0.01}
                step="0.01"
                defaultValue={(i.listPriceMinor / 100).toFixed(2)}
                className={FIELD}
                dir="ltr"
              />
            </label>
          ))}
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('delivery')}</span>
            <input
              name="delivery"
              type="number"
              required
              min={0}
              max={100}
              step="0.01"
              defaultValue="15.00"
              className={FIELD}
              dir="ltr"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('note')}</span>
            <textarea name="note" maxLength={500} rows={2} className={AREA} />
          </label>
          <p className="text-sm text-muted-foreground">{t('quoteHelp')}</p>
          <div>
            <Button type="submit">{t('sendQuote')}</Button>
          </div>
        </form>
      ) : null}

      {side === 'customer' && !closed && !accepted ? (
        <form action={closeRequest}>
          {hidden}
          <Button type="submit" variant="link" className="h-auto p-0">
            {t('close')}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

const ERRORS = {
  UNAVAILABLE: 'errors.UNAVAILABLE',
  OWN_PRODUCT: 'errors.OWN_PRODUCT',
  MIXED_SHOPS: 'errors.MIXED_SHOPS',
  TOO_MANY: 'errors.TOO_MANY',
  CLOSED: 'errors.CLOSED',
  ALREADY_ACCEPTED: 'errors.ALREADY_ACCEPTED',
  QUOTE_UNAVAILABLE: 'errors.QUOTE_UNAVAILABLE',
  NOT_DELIVERABLE: 'errors.NOT_DELIVERABLE',
  BELOW_MINIMUM: 'errors.BELOW_MINIMUM',
} as const;

export function errorKey(code: string) {
  return ERRORS[code as keyof typeof ERRORS] ?? 'errors.failed';
}
