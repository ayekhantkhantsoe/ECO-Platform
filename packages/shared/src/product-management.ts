import { z } from 'zod';

import type { Localized } from './catalog-types.js';

export const MAX_VARIANTS = 50;
export const MAX_VARIANT_OPTIONS = 5;
/** Highest price a seller can set, in fils (AED 100,000). */
export const MAX_PRICE_MINOR = 10_000_000;

const optionText = z.string().trim().min(1).max(30);

export const variantInputSchema = z
  .object({
    /** Present when editing an existing variant; absent for a new one. */
    id: z.uuid().optional(),
    /** Left out → the API makes one. Must be unique across ECO. */
    sku: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[A-Za-z0-9._-]+$/)
      .optional(),
    /** e.g. { "Colour": "Sand", "Size": "M" } */
    options: z
      .record(optionText, optionText)
      .refine((o) => Object.keys(o).length <= MAX_VARIANT_OPTIONS),
    /** VAT-inclusive price in fils */
    priceMinor: z.number().int().min(1).max(MAX_PRICE_MINOR),
    /** A genuine former price (must be higher than the price), shown struck through */
    compareAtMinor: z.number().int().min(1).max(MAX_PRICE_MINOR).nullish(),
    stock: z.number().int().min(0).max(100_000),
  })
  .refine((v) => v.compareAtMinor == null || v.compareAtMinor > v.priceMinor, {
    path: ['compareAtMinor'],
  });
export type VariantInput = z.infer<typeof variantInputSchema>;

const requiredText = (max: number) => z.string().trim().min(2).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();

/** Create or replace one of the seller's products (variants are replaced as a whole). */
export const productInputSchema = z.object({
  name: z.object({ en: requiredText(120), ar: optionalText(120) }),
  description: z.object({ en: optionalText(5000), ar: optionalText(5000) }),
  categoryId: z.uuid(),
  brand: z.string().trim().max(60).nullish(),
  /** Customers only see ACTIVE products (decision M4: no review before going live). */
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']),
  variants: z.array(variantInputSchema).min(1).max(MAX_VARIANTS),
});
export type ProductInput = z.infer<typeof productInputSchema>;

export type SellerProductStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';

/** A row in the seller's product list. */
export type SellerProductRow = {
  id: string;
  slug: string;
  name: Localized;
  status: SellerProductStatus;
  priceFromMinor: number;
  variantCount: number;
  stockTotal: number;
  imageCount: number;
  cover: string | null;
  /** Why staff hid the product, or null when it is not hidden. */
  hiddenReason: string | null;
};

/** Everything the product form edits. */
export type SellerProductDetail = {
  id: string;
  slug: string;
  name: Localized;
  description: Localized;
  categoryId: string | null;
  brand: string | null;
  status: SellerProductStatus;
  hiddenReason: string | null;
  variants: {
    id: string;
    sku: string;
    options: Record<string, string>;
    priceMinor: number;
    compareAtMinor: number | null;
    stock: number;
  }[];
};
