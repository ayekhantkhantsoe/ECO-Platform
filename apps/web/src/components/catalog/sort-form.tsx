'use client';

import { useTranslations } from 'next-intl';
import Form from 'next/form';
import { useRef } from 'react';

const SORTS = ['relevance', 'newest', 'price_asc', 'price_desc'] as const;

/** Sort select that keeps every current filter (hidden fields) and applies on change. */
export function SortForm({
  action,
  query,
  sort,
}: {
  action: string;
  query: Record<string, string | string[]>;
  sort: string;
}) {
  const t = useTranslations('catalog.sort');
  const form = useRef<HTMLFormElement>(null);

  return (
    <Form
      ref={form}
      action={action}
      scroll={false}
      className="flex items-center gap-2"
    >
      {Object.entries(query).flatMap(([key, value]) =>
        key === 'sort' || key === 'page'
          ? []
          : (Array.isArray(value) ? value : [value]).map((v) => (
              <input key={`${key}-${v}`} type="hidden" name={key} value={v} />
            )),
      )}
      <label htmlFor="sort" className="text-sm font-medium whitespace-nowrap">
        {t('label')}
      </label>
      <select
        id="sort"
        name="sort"
        defaultValue={sort}
        onChange={() => form.current?.requestSubmit()}
        className="h-11 rounded-md border border-input bg-card px-3"
      >
        {SORTS.map((value) => (
          <option key={value} value={value}>
            {t(value)}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="h-11 rounded-md border px-3">
          {t('apply')}
        </button>
      </noscript>
    </Form>
  );
}
