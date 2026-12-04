import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AddressForm } from '@/components/account/address-form';
import { getProfile } from '@/lib/account/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('account.addresses');
  return { title: t('addTitle'), robots: { index: false } };
}

/** U3/U4 — add an address. Name and phone start from the profile. */
export default async function NewAddressPage() {
  const t = await getTranslations('account.addresses');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('addTitle')}
      </h1>
      <Suspense
        fallback={
          <div
            aria-hidden
            className="h-[640px] max-w-xl animate-pulse rounded-xl bg-muted"
          />
        }
      >
        <NewAddress />
      </Suspense>
    </div>
  );
}

async function NewAddress() {
  const profile = await getProfile();
  return (
    <AddressForm
      defaults={{
        recipient: profile.fullName ?? undefined,
        phone: profile.phone ?? undefined,
      }}
    />
  );
}
