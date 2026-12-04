'use client';

import type { VariantView } from '@eco/shared';
import { Check, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { useCart } from '@/lib/cart/cart-provider';
import { formatPrice, optionText } from '@/lib/localized';

/**
 * B2 — "Added to your bag" side panel after Add to bag (spec §4: inline confirmation with
 * View bag, no forced checkout). Closing returns focus to the Add button.
 */
export function AddedToBag({
  open,
  onOpenChange,
  name,
  variant,
  quantity,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  variant: VariantView;
  quantity: number;
}) {
  const t = useTranslations('bag.added');
  const locale = useLocale();
  const { cart } = useCart();
  const options = optionText(variant.options);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/50" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] flex-col rounded-t-2xl bg-card shadow-(--eco-shadow-overlay) sm:inset-y-0 sm:end-0 sm:start-auto sm:w-[440px] sm:max-h-none sm:rounded-none">
          <div className="flex items-center justify-between border-b py-3 ps-6 pe-3">
            <Dialog.Title className="flex items-center gap-2.5 text-lg font-semibold">
              <span className="flex size-7 items-center justify-center rounded-full bg-success text-white">
                <Check aria-hidden className="size-4" />
              </span>
              {t('title')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label={t('close')}>
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            {t('description')}
          </Dialog.Description>

          <div className="flex flex-col gap-6 overflow-y-auto p-6">
            <div className="flex flex-col gap-1">
              <span className="font-semibold">{name}</span>
              <span className="text-sm text-muted-foreground">
                {options ? `${options} · ` : ''}
                {t('quantity', { count: quantity })}
              </span>
              <span className="font-semibold tabular-nums">
                <bdi>{formatPrice(variant.price, locale)}</bdi>
              </span>
            </div>

            {cart ? (
              <div className="flex items-baseline justify-between border-t pt-4">
                <span>{t('subtotal', { count: cart.itemCount })}</span>
                <strong className="text-lg tabular-nums">
                  <bdi>{formatPrice(cart.subtotal, locale)}</bdi>
                </strong>
              </div>
            ) : null}

            <div className="flex flex-col gap-2.5">
              <Button asChild>
                <Link href="/checkout">{t('checkout')}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/cart">{t('viewBag')}</Link>
              </Button>
              <Dialog.Close asChild>
                <Button variant="ghost">{t('continue')}</Button>
              </Dialog.Close>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
