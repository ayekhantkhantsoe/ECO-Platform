import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { AddressForm } from '@/components/account/address-form';
import { getAddress } from '@/lib/account/data';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('account.addresses');
  return { title: t('editTitle'), robots: { index: false } };
}

export default async function EditAddressPage({
  params,
}: PageProps<'/[locale]/account/addresses/[id]/edit'>) {
  const t = await getTranslations('account.addresses');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold lg:text-[32px]">
        {t('editTitle')}
      </h1>
      <Suspense
        fallback={
          <div
            aria-hidden
            className="h-[640px] max-w-xl animate-pulse rounded-xl bg-muted"
          />
        }
      >
        <EditAddress params={params} />
      </Suspense>
    </div>
  );
}

async function EditAddress({
  params,
}: Pick<PageProps<'/[locale]/account/addresses/[id]/edit'>, 'params'>) {
  const { id } = await params;
  const address = await getAddress(id);
  if (!address) notFound();
  return <AddressForm address={address} />;
}
