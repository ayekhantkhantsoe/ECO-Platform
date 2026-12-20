'use client';

import { ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useCart } from '@/lib/cart/cart-provider';

/** Header bag icon with the item count (spec §2: "Bag with quantity"). */
export function BagLink() {
  const t = useTranslations('nav');
  const { cart } = useCart();
  const count = cart?.itemCount ?? 0;
  return (
    <Link
      href="/cart"
      aria-label={count ? t('bagWithCount', { count }) : t('bag')}
      className="relative inline-flex size-11 items-center justify-center rounded-md hover:bg-muted"
    >
      <ShoppingBag aria-hidden className="size-5" />
      {count ? (
        <span
          aria-hidden
          className="absolute end-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground tabular-nums"
        >
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </Link>
  );
}
