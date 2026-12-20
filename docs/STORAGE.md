# Product photos (Supabase Storage)

Product photos live in one **public** Storage bucket, `product-images`. Anyone can view a
photo; only the API (with the secret key) can create upload links or delete files.

## How an upload works

1. Browser → API `POST /products/:id/images/upload-url` `{contentType, size}`. The API checks
   the caller (shop owner, STAFF or ADMIN), the type (JPEG/PNG/WebP), the size (≤ 5 MB) and
   the limit (8 photos), then asks Storage for a one-time upload token for
   `shops/{shopId}/products/{productId}/{uuid}.{ext}`.
2. Browser → Storage directly, with that token (`uploadToSignedUrl`). The file never passes
   through the API.
3. Browser → API `POST /products/:id/images` `{path, alt?}`. The API checks the file really
   exists with an allowed type and size (a bad file is deleted), then adds it to the product.
   The first photo is the cover. `PUT .../order` reorders, `DELETE .../:imageId` removes
   (and deletes the file).

Rules live in `packages/shared/src/product-images.ts`.

## One-time setup (Supabase dashboard → SQL editor)

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp']);
```

The bucket enforces the same size and type limits as a second line of defence. No RLS
policies are needed: uploads use signed tokens and deletes use the secret key.

## Environment

`apps/api/.env`:

```
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SECRET_KEY=<secret key from Project Settings → API keys>
SUPABASE_STORAGE_BUCKET=product-images
```

The secret key is server-only: never put it in `apps/web`, never commit it. Without it the
upload endpoints answer `503 STORAGE_NOT_CONFIGURED`; everything else keeps working.

`apps/web` needs only `NEXT_PUBLIC_SUPABASE_URL` (already set); `next.config.ts` allows
`next/image` to load from that host's `/storage/v1/object/public/**`.

## Trying it

1. Make yourself an admin: `update "User" set role = 'ADMIN' where email = '<you>';`
2. Find a product id: `select id, slug from "Product";`
3. Sign in, open `/account/shop/products/<id>/images`, add photos.
4. The photos appear on the product page and on cards in listings.

## Troubleshooting

- **503 STORAGE_NOT_CONFIGURED**: `SUPABASE_URL` or `SUPABASE_SECRET_KEY` missing; restart the API.
- **503 STORAGE_ERROR** (API log shows Storage's status): wrong key, or the bucket doesn't exist.
- **Photo uploads but doesn't show**: check the browser's network tab; a 400 from
  `/_next/image` means the host isn't in `images.remotePatterns` (restart `next dev` after
  changing `NEXT_PUBLIC_SUPABASE_URL`).
- **Files left in the bucket**: an upload that was never registered (browser closed midway)
  stays as an orphan. Harmless; a cleanup job can remove files not referenced by any product.
