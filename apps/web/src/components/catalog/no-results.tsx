import { SearchX } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/navigation';

/** C3 — never a blank page: spelling suggestion, tips, categories and "Find it for me". */
export async function NoResults({
  query,
  suggestion,
}: {
  query?: string;
  suggestion: string | null;
}) {
  const t = await getTranslations('catalog.empty');

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-muted">
          <SearchX aria-hidden className="size-6 text-muted-foreground" />
        </span>
        {/* With a query the page heading already says "Results for …"; don't repeat it. */}
        <h2 className={query ? 'sr-only' : 'text-xl font-semibold'}>
          {query ? t('titleFor', { q: query }) : t('title')}
        </h2>
        {suggestion ? (
          <p>
            {t.rich('didYouMean', {
              link: (chunks) => (
                <Link
                  href={{ pathname: '/search', query: { q: suggestion } }}
                  className="font-semibold text-primary underline underline-offset-4"
                >
                  {chunks}
                </Link>
              ),
              suggestion,
            })}
          </p>
        ) : null}
      </div>
      <ul className="list-disc ps-5 text-muted-foreground">
        <li>{t('tipSpelling')}</li>
        <li>{t('tipShorter')}</li>
        <li>{t('tipLanguage')}</li>
      </ul>
      <Link
        href="/help-me-shop"
        className="flex flex-col gap-1 rounded-xl border bg-card p-5 hover:bg-muted"
      >
        <span className="font-semibold">{t('findItTitle')}</span>
        <span className="text-sm text-muted-foreground">{t('findItBody')}</span>
      </Link>
      <Link
        href="/shop"
        className="font-semibold text-primary underline-offset-4 hover:underline"
      >
        {t('browseAll')}
      </Link>
    </div>
  );
}
