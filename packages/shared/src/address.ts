import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { z } from 'zod';

import { isCountryCode } from './countries.js';

/**
 * Country-aware address rules (spec §5 S5 "Delivery", §6 AddressForm).
 * One table drives both the API's validation and the web form's fields and labels,
 * so the two can never disagree. Add a country by adding an entry to ADDRESS_FORMATS.
 */

export const MAX_ADDRESSES = 10;

/** Columns of the Address table a form can show (recipient and phone are always shown). */
export const ADDRESS_FIELDS = [
  'line1',
  'line2',
  'area',
  'city',
  'region',
  'postalCode',
  'landmark',
] as const;
export type AddressField = (typeof ADDRESS_FIELDS)[number];

/** Message keys for field labels (web: messages `address.labels.*`). */
export type AddressLabel =
  | 'streetBuilding'
  | 'apartment'
  | 'emirate'
  | 'area'
  | 'district'
  | 'landmark'
  | 'line1'
  | 'line2'
  | 'city'
  | 'townCity'
  | 'county'
  | 'state'
  | 'region'
  | 'postcode'
  | 'zip'
  | 'postalCode';

export type AddressFormat = {
  /** Fields in display order. */
  fields: readonly AddressField[];
  required: readonly AddressField[];
  labels: Record<AddressField, AddressLabel>;
  /** A fixed list renders as a select; values are stored as written here. */
  regions?: readonly string[];
  postalCode?: { pattern: RegExp; example: string; uppercase?: boolean };
  /** Hint shown under the form, e.g. "No postcode needed in the UAE." */
  note?: 'noPostcode';
  /** Lines of the printed address, top to bottom. */
  lines: (a: AddressLike) => string[];
};

const BASE_LABELS: Record<AddressField, AddressLabel> = {
  line1: 'line1',
  line2: 'line2',
  area: 'district',
  city: 'city',
  region: 'region',
  postalCode: 'postalCode',
  landmark: 'landmark',
};

export const UAE_EMIRATES = [
  'Abu Dhabi',
  'Dubai',
  'Sharjah',
  'Ajman',
  'Umm Al Quwain',
  'Ras Al Khaimah',
  'Fujairah',
] as const;

const join = (...parts: (string | null | undefined)[]) =>
  parts.filter((p) => p && p.trim()).join(', ');
const compact = (lines: (string | null | undefined)[]) =>
  lines.filter((l): l is string => Boolean(l && l.trim()));

const DEFAULT_FORMAT: AddressFormat = {
  fields: ['line1', 'line2', 'city', 'region', 'postalCode'],
  required: ['line1', 'city'],
  labels: BASE_LABELS,
  lines: (a) =>
    compact([a.line1, a.line2, join(a.city, a.postalCode), a.region]),
};

export const ADDRESS_FORMATS: Record<string, AddressFormat> = {
  // UAE: no postcodes; emirate + area; landmarks help couriers.
  AE: {
    fields: ['region', 'area', 'line1', 'line2', 'landmark'],
    required: ['region', 'area', 'line1'],
    labels: {
      ...BASE_LABELS,
      region: 'emirate',
      area: 'area',
      line1: 'streetBuilding',
      line2: 'apartment',
    },
    regions: UAE_EMIRATES,
    note: 'noPostcode',
    lines: (a) =>
      compact([join(a.line2, a.line1), a.area, a.region, a.landmark]),
  },
  SA: {
    fields: ['line1', 'line2', 'area', 'city', 'postalCode', 'region'],
    required: ['line1', 'area', 'city', 'postalCode'],
    labels: { ...BASE_LABELS, region: 'region' },
    postalCode: { pattern: /^\d{5}(-\d{4})?$/, example: '12271' },
    lines: (a) =>
      compact([a.line1, a.line2, a.area, join(a.city, a.postalCode), a.region]),
  },
  // UK: postcode first (lookup-friendly), county optional.
  GB: {
    fields: ['postalCode', 'line1', 'line2', 'city', 'region'],
    required: ['postalCode', 'line1', 'city'],
    labels: {
      ...BASE_LABELS,
      postalCode: 'postcode',
      city: 'townCity',
      region: 'county',
    },
    postalCode: {
      pattern: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/,
      example: 'SW1A 1AA',
      uppercase: true,
    },
    lines: (a) => compact([a.line1, a.line2, a.city, a.region, a.postalCode]),
  },
  US: {
    fields: ['line1', 'line2', 'city', 'region', 'postalCode'],
    required: ['line1', 'city', 'region', 'postalCode'],
    labels: { ...BASE_LABELS, region: 'state', postalCode: 'zip' },
    postalCode: { pattern: /^\d{5}(-\d{4})?$/, example: '10001' },
    lines: (a) =>
      compact([
        a.line1,
        a.line2,
        `${join(a.city, a.region)} ${a.postalCode ?? ''}`.trim(),
      ]),
  },
};

export function addressFormat(countryCode: string): AddressFormat {
  return ADDRESS_FORMATS[countryCode] ?? DEFAULT_FORMAT;
}

export type AddressLike = {
  countryCode: string;
  recipient: string;
  phone: string;
} & Partial<Record<AddressField, string | null>>;

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  text(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

/** Shape check only; country rules are applied by `validateAddress`. */
export const addressInputSchema = z.object({
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .refine(isCountryCode, 'Unknown country'),
  recipient: text(100).min(1),
  phone: text(32).min(1),
  line1: optionalText(200),
  line2: optionalText(200),
  area: optionalText(100),
  city: optionalText(100),
  region: optionalText(100),
  postalCode: optionalText(20),
  landmark: optionalText(200),
  /** "Home", "Work" or the customer's own word. */
  label: optionalText(40),
  isDefault: z.boolean().optional().default(false),
});

export type AddressInput = z.input<typeof addressInputSchema>;
export type ParsedAddressInput = z.output<typeof addressInputSchema>;

export type AddressIssueField =
  AddressField | 'recipient' | 'phone' | 'countryCode';
export type AddressIssue = {
  field: AddressIssueField;
  code: 'required' | 'invalid';
};

export type ValidAddress = Omit<ParsedAddressInput, AddressField> &
  Record<AddressField, string | null>;

/**
 * Applies the country's rules. Fields the country doesn't use are cleared, the phone is
 * normalised to E.164, and the postcode is normalised (e.g. upper-case for the UK).
 */
export function validateAddress(
  input: ParsedAddressInput,
): { ok: true; address: ValidAddress } | { ok: false; issues: AddressIssue[] } {
  const format = addressFormat(input.countryCode);
  const issues: AddressIssue[] = [];
  const address = { ...input } as ValidAddress;

  for (const field of ADDRESS_FIELDS) {
    if (!format.fields.includes(field)) address[field] = null;
  }
  for (const field of format.required) {
    if (!address[field]) issues.push({ field, code: 'required' });
  }

  if (
    format.regions &&
    address.region &&
    !format.regions.includes(address.region)
  ) {
    issues.push({ field: 'region', code: 'invalid' });
  }

  if (address.postalCode && format.postalCode) {
    const value = format.postalCode.uppercase
      ? address.postalCode.toUpperCase().replace(/\s+/g, ' ')
      : address.postalCode;
    if (!format.postalCode.pattern.test(value)) {
      issues.push({ field: 'postalCode', code: 'invalid' });
    } else {
      address.postalCode = value;
    }
  }

  const phone = normalizePhoneForCountry(input.phone, input.countryCode);
  if (!phone) issues.push({ field: 'phone', code: 'invalid' });
  else address.phone = phone;

  return issues.length ? { ok: false, issues } : { ok: true, address };
}

/** "+971 50 123 4567" or "050 123 4567" with country AE → "+971501234567"; null if invalid. */
export function normalizePhoneForCountry(
  value: string,
  countryCode: string,
): string | null {
  const parsed = parsePhoneNumberFromString(
    value,
    countryCode as Parameters<typeof parsePhoneNumberFromString>[1],
  );
  return parsed?.isValid() ? parsed.number : null;
}

/** Printed address lines, without the country name (the UI adds it in the reader's language). */
export function addressLines(address: AddressLike): string[] {
  return addressFormat(address.countryCode).lines(address);
}
