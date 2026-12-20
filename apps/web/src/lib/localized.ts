import {
  DEFAULT_LOCALE,
  formatMoney,
  type Localized,
  type Money,
} from '@eco/shared';

/**
 * Picks the reader's language from a { en, ar } value. When it's missing we fall back to
 * English and say so with `lang`, so the fragment can be marked `lang="en"` inside Arabic
 * pages (spec S9: "Product description available in English").
 */
export function pick(
  text: Localized | undefined | null,
  locale: string,
): { value: string; lang: string; fallback: boolean } {
  const own = text?.[locale];
  if (own) return { value: own, lang: locale, fallback: false };
  const fallback = text?.[DEFAULT_LOCALE] ?? Object.values(text ?? {})[0] ?? '';
  return {
    value: fallback,
    lang: DEFAULT_LOCALE,
    fallback: locale !== DEFAULT_LOCALE,
  };
}

/** Plain string version of `pick`, for alt text and aria labels. */
export function pickText(
  text: Localized | undefined | null,
  locale: string,
): string {
  return pick(text, locale).value;
}

/** AED 189.00 / ‏189.00 د.إ.‏ with Western digits (decision log). */
export function formatPrice(value: Money, locale: string): string {
  return formatMoney(value, locale === 'ar' ? 'ar-AE' : 'en-AE');
}

/** Country name in the reader's language, e.g. "United Arab Emirates" / "الإمارات العربية المتحدة". */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

const OPTION_ORDER = ['color', 'size'];

/** "Sand · M": option values in a stable order (colour, size, then the rest). */
export function optionText(options: Record<string, string>): string {
  const rank = (k: string) =>
    OPTION_ORDER.includes(k) ? OPTION_ORDER.indexOf(k) : OPTION_ORDER.length;
  return Object.keys(options)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((k) => options[k])
    .join(' · ');
}

/** 20 Dec 2026, with Western digits in Arabic too (decision log). */
export function formatDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-AE-u-nu-latn' : 'en-AE',
    {
      dateStyle: 'medium',
    },
  ).format(new Date(iso));
}
