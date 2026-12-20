import { addressLines, isDeliveryCountry, MAX_ADDRESSES } from '@eco/shared';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AddressActions } from '@/components/account/address-actions';
import { FormMessage } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getAddresses } from '@/lib/account/data';
import { param } from '@/lib/auth/paths';
import { countryName } from '@/lib/localized';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('addresses'), robots: { index: false } };
}

/** U2 — address book. Each address is printed in its own country's format. */
export default async function AddressesPage({
  searchParams,
}: PageProps<'/[locale]/account/addresses'>) {
  const t = await getTranslations('account.addresses');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
          {t('title')}
        </h1>
        <Button asChild>
          <Link href="/account/addresses/new">
            <Plus aria-hidden />
            {t('add')}
          </Link>
        </Button>
      </div>
      <Suspense
        fallback={
          <div aria-hidden className="h-56 animate-pulse rounded-xl bg-muted" />
        }
      >
        <AddressList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AddressList({
  searchParams,
}: Pick<PageProps<'/[locale]/account/addresses'>, 'searchParams'>) {
  const t = await getTranslations('account.addresses');
  const locale = await getLocale();
  const saved = param((await searchParams).saved);
  const addresses = await getAddresses();

  return (
    <>
      {saved ? (
        <FormMessage tone="success">
          {saved === '1' ? t('saved') : t('savedNamed', { name: saved })}
        </FormMessage>
      ) : null}

      {addresses.length ? (
        <ul className="grid gap-4 md:grid-cols-2">
          {addresses.map((a) => {
            const name = a.label || a.recipient;
            return (
              <li
                key={a.id}
                className={`flex flex-col gap-3 rounded-xl bg-card p-5 ${a.isDefault ? 'border-2 border-primary' : 'border'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">{name}</h2>
                  {a.isDefault ? (
                    <span className="rounded-full bg-success-surface px-2.5 py-1 text-xs font-semibold text-success">
                      {t('default')}
                    </span>
                  ) : !isDeliveryCountry(a.countryCode) ? (
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                      {t('noDelivery')}
                    </span>
                  ) : null}
                </div>
                <address className="leading-relaxed not-italic">
                  {a.recipient}
                  {addressLines(a).map((line, index) => (
                    <span key={`${index}-${line}`} className="block">
                      <bdi>{line}</bdi>
                    </span>
                  ))}
                  <span className="block">
                    {countryName(a.countryCode, locale)}
                  </span>
                  <span className="block text-muted-foreground" dir="ltr">
                    {a.phone}
                  </span>
                </address>
                <AddressActions id={a.id} isDefault={a.isDefault} name={name} />
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-xl border bg-card p-6">
          <p className="font-semibold">{t('emptyTitle')}</p>
          <p className="text-muted-foreground">{t('emptyBody')}</p>
        </div>
      )}

      <p className="max-w-2xl text-sm text-muted-foreground">
        {t('footnote', { max: MAX_ADDRESSES })}
      </p>
    </>
  );
}
