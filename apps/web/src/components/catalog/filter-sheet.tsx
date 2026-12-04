'use client';

import type { Facets } from '@eco/shared';
import { SlidersHorizontal, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { CatalogParams } from '@/lib/catalog-api';

import { FilterForm } from './filter-form';

/** C2 — filters in a bottom sheet on phones. Applies when the customer taps "Show results". */
export function FilterSheet({
  action,
  clearHref,
  facets,
  params,
  activeCount,
}: {
  action: string;
  clearHref: { pathname: string; query: Record<string, string | string[]> };
  facets: Facets;
  params: CatalogParams;
  activeCount: number;
}) {
  const t = useTranslations('catalog.filters');
  const [open, setOpen] = useState(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="compact" className="lg:hidden">
          <SlidersHorizontal aria-hidden />
          {activeCount ? t('openWithCount', { count: activeCount }) : t('open')}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/50" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl bg-card shadow-(--eco-shadow-overlay)">
          <div className="flex items-center justify-between border-b px-5 py-2">
            <Dialog.Title className="text-lg font-semibold">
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
          <div className="overflow-y-auto px-5 pt-5">
            <FilterForm
              action={action}
              facets={facets}
              params={params}
              autoApply={false}
              onSubmitted={() => setOpen(false)}
              footer={
                <div className="sticky bottom-0 -mx-5 grid grid-cols-[1fr_2fr] gap-3 border-t bg-card px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <Button asChild variant="outline">
                    <Link href={clearHref} onClick={() => setOpen(false)}>
                      {t('clearAll')}
                    </Link>
                  </Button>
                  <Button type="submit">{t('showResults')}</Button>
                </div>
              }
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
