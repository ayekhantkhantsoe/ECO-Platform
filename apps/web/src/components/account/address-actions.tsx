'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import {
  makeDefaultAddress,
  removeAddress,
  type AddressActionState,
} from '@/lib/account/actions';

/** Edit / Set as default / Remove (asks once before removing). */
export function AddressActions({
  id,
  isDefault,
  name,
}: {
  id: string;
  isDefault: boolean;
  name: string;
}) {
  const t = useTranslations('account.addresses');
  const [confirming, setConfirming] = useState(false);
  const [removeState, remove, removing] = useActionState<
    AddressActionState,
    FormData
  >(removeAddress, {});
  const [defaultState, makeDefault, defaulting] = useActionState<
    AddressActionState,
    FormData
  >(makeDefaultAddress, {});

  if (confirming) {
    return (
      <form
        action={remove}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3"
      >
        <input type="hidden" name="id" value={id} />
        <span className="text-sm font-medium" role="status">
          {t('confirmRemove', { name })}
        </span>
        <Button
          type="submit"
          variant="destructive"
          size="compact"
          disabled={removing}
        >
          {t('remove')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="compact"
          onClick={() => setConfirming(false)}
        >
          {t('keep')}
        </Button>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-5 border-t pt-1">
      <Link
        href={`/account/addresses/${id}/edit`}
        aria-label={t('editNamed', { name })}
        className="flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
      >
        {t('edit')}
      </Link>
      <Button
        variant="link"
        className="h-11 px-0"
        aria-label={t('removeNamed', { name })}
        onClick={() => setConfirming(true)}
      >
        {t('remove')}
      </Button>
      {!isDefault ? (
        <form action={makeDefault}>
          <input type="hidden" name="id" value={id} />
          <Button
            type="submit"
            variant="link"
            className="h-11 px-0"
            disabled={defaulting}
          >
            {t('makeDefault')}
          </Button>
        </form>
      ) : null}
      {removeState.error || defaultState.error ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {t('actionFailed')}
        </p>
      ) : null}
    </div>
  );
}
