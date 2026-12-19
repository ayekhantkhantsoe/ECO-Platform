import { z } from 'zod';

/** ?size=M&size=L arrives as an array; ?size=M as a string. Accept both. */
const many = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) =>
    (Array.isArray(v) ? v : v ? [v] : [])
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20),
  );

export const SORTS = [
  'relevance',
  'newest',
  'price_asc',
  'price_desc',
] as const;
export type Sort = (typeof SORTS)[number];

export const PAGE_SIZE = 24;
/** "Show more" grows the list; past this the customer should narrow the search. */
export const MAX_PAGE = 10;

export const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  /** Only this shop's products (shop page, D01a). */
  shop: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  /** Price bounds in minor units (fils), inclusive. */
  priceMin: z.coerce.number().int().min(0).optional(),
  priceMax: z.coerce.number().int().min(0).optional(),
  size: many,
  color: many,
  brand: many,
  inStock: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  sort: z.enum(SORTS).default('relevance'),
  /** Page N shows the first N × PAGE_SIZE products ("Show more", C1). */
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
});

export type ListQuery = z.output<typeof listQuerySchema>;
