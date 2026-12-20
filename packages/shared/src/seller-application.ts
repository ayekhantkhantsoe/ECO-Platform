import { z } from 'zod';

/** How many example products an applicant shows (what they say they will sell). */
export const SELLER_SAMPLES_MIN = 3;
export const SELLER_SAMPLES_MAX = 5;
export const SELLER_MAX_CATEGORIES = 10;

export const sellerSampleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
  /** Indicative price in AED (not a listing; real prices are set per product later) */
  priceAed: z.number().positive().max(1_000_000).optional(),
});
export type SellerSample = z.infer<typeof sellerSampleSchema>;

export const BUSINESS_TYPES = ['INDIVIDUAL', 'COMPANY'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/** The seller application form. The API checks it again; `acceptedTerms` must be ticked. */
export const sellerApplicationSchema = z.object({
  shopName: z.string().trim().min(2).max(60),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{7,20}$/),
  businessType: z.enum(BUSINESS_TYPES),
  /** Optional (anyone may sell, decision M1); companies are asked for it */
  licenseNumber: z.string().trim().min(3).max(60).optional(),
  categoryIds: z.array(z.uuid()).min(1).max(SELLER_MAX_CATEGORIES),
  samples: z
    .array(sellerSampleSchema)
    .min(SELLER_SAMPLES_MIN)
    .max(SELLER_SAMPLES_MAX),
  acceptedTerms: z.literal(true),
});
export type SellerApplicationInput = z.infer<typeof sellerApplicationSchema>;

export const sellerRejectSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export type SellerReject = z.infer<typeof sellerRejectSchema>;

export type SellerApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** What the applicant sees about their own application. */
export type SellerApplicationView = {
  id: string;
  status: SellerApplicationStatus;
  shop: { id: string; slug: string; name: string };
  businessType: BusinessType;
  phone: string;
  licenseNumber: string | null;
  categoryIds: string[];
  samples: SellerSample[];
  rejectionReason: string | null;
  createdAt: string;
};

/** A row in the staff review list. */
export type SellerApplicationReview = SellerApplicationView & {
  applicant: { id: string; email: string | null; fullName: string | null };
  categories: { id: string; name: Record<string, string> }[];
};
