import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/min';

/** Countries listed first in the picker (ECO launches in the UAE, then the Gulf). */
const PREFERRED: CountryCode[] = ['AE', 'SA', 'QA', 'KW', 'BH', 'OM'];

export const DEFAULT_COUNTRY: CountryCode = 'AE';

export function isCountryCode(value: string): value is CountryCode {
  return (getCountries() as string[]).includes(value);
}

/**
 * "50 123 4567" + AE → "+971501234567" (E.164), or null when it isn't a valid number
 * for that country. Also accepts a full "+971…" number typed into the field.
 */
export function toE164(country: string, input: string): string | null {
  const region = isCountryCode(country) ? country : DEFAULT_COUNTRY;
  const parsed = parsePhoneNumberFromString(input.trim(), region);
  return parsed?.isValid() ? parsed.number : null;
}

/** "+971501234567" → "+971 50 ••• 4567", for "we sent a code to …". */
export function maskPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return e164;
  const national = parsed.formatNational().replace(/^0/, '');
  const digits = national.replace(/\D/g, '');
  const first = digits.slice(0, 2);
  const last = digits.slice(-4);
  return `+${parsed.countryCallingCode} ${first} ••• ${last}`;
}

export type CountryOption = { code: CountryCode; label: string };

/** Every country, preferred ones first, names in the UI language: "United Arab Emirates (+971)". */
export function countryOptions(locale: string): CountryOption[] {
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  const option = (code: CountryCode): CountryOption => ({
    code,
    label: `${names.of(code) ?? code} (+${getCountryCallingCode(code)})`,
  });
  const rest = getCountries()
    .filter((code) => !PREFERRED.includes(code))
    .map(option)
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  return [...PREFERRED.map(option), ...rest];
}
