import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { BagView } from '@/components/bag/bag-view';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages');
  return { title: t('cart'), robots: { index: false } };
}

/** B1/B3 — the bag lives on the device (guest) or the account, so it renders in the browser. */
export default function CartPage() {
  return (
    <div className="py-6 lg:py-8">
      <BagView />
    </div>
  );
}
