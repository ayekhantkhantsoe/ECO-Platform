import { z } from 'zod';

import type { Localized } from './catalog-types.js';

/**
 * Product photo rules shared by the API and the web app (seller upload, decision D01a).
 *
 * Photos live in a public Supabase Storage bucket. The browser uploads straight to Storage
 * with a one-time signed URL the API hands out, so big files never pass through the API:
 *
 *   1. POST /products/:id/images/upload-url  → { bucket, path, token }
 *   2. browser uploads the file to Storage with that token
 *   3. POST /products/:id/images             → the API checks the file and adds it to the product
 *
 * The bucket itself also enforces the size and type limits (docs/STORAGE.md), so a client that
 * skips step 1's checks still can't upload anything else.
 */

/** Allowed photo types and the file extension each one is stored with. */
export const PRODUCT_IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;
export type ProductImageType = keyof typeof PRODUCT_IMAGE_TYPES;
export const PRODUCT_IMAGE_EXTENSIONS = Object.values(PRODUCT_IMAGE_TYPES);

/** 5 MB. Keep in step with the bucket's file size limit (docs/STORAGE.md). */
export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Most photos on one product. The first one is the cover. */
export const MAX_PRODUCT_IMAGES = 8;
/** Default Storage bucket name; the API can override it with SUPABASE_STORAGE_BUCKET. */
export const PRODUCT_IMAGE_BUCKET = 'product-images';

/** Step 1: what the browser is about to upload. */
export const imageUploadRequestSchema = z.object({
  contentType: z.enum(
    Object.keys(PRODUCT_IMAGE_TYPES) as [
      ProductImageType,
      ...ProductImageType[],
    ],
  ),
  size: z.number().int().min(1).max(PRODUCT_IMAGE_MAX_BYTES),
});
export type ImageUploadRequest = z.infer<typeof imageUploadRequestSchema>;

/** Where a product's photo files live inside the bucket. */
export function productImagePrefix(shopId: string, productId: string): string {
  return `shops/${shopId}/products/${productId}/`;
}

/** Step 2 needs these: upload `path` to `bucket` with `token`. */
export type ImageUploadTicket = {
  bucket: string;
  path: string;
  token: string;
};

/** Step 3: tell the API the file is uploaded. */
export const imageRegisterSchema = z.object({
  path: z.string().min(1).max(300),
  /** Optional description for screen readers, per language. */
  alt: z
    .record(z.string().min(2).max(10), z.string().trim().max(200))
    .optional(),
});
export type ImageRegister = z.infer<typeof imageRegisterSchema>;

/** New order of a product's photos, by id. The first one becomes the cover. */
export const imageOrderSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(MAX_PRODUCT_IMAGES),
});
export type ImageOrder = z.infer<typeof imageOrderSchema>;

/** A photo as the product's owner sees it (the customer-facing shape is `ProductImage`). */
export type ManagedImage = {
  id: string;
  url: string;
  alt: Localized;
};
