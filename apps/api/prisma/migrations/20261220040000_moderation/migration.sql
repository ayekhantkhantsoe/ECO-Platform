-- Staff moderation (M4): hide a product, suspend a shop, each with a reason.
ALTER TABLE "Product" ADD COLUMN "hiddenAt" TIMESTAMPTZ(3),
ADD COLUMN "hiddenReason" TEXT;

ALTER TABLE "Shop" ADD COLUMN "suspendedReason" TEXT;
