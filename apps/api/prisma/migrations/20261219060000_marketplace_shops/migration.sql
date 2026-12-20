-- Marketplace (decision D01a): sellers have shops, every product belongs to a shop.

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'SELLER' BEFORE 'STAFF';

-- CreateEnum
CREATE TYPE "ShopStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'CLOSED');

-- CreateTable
CREATE TABLE "Shop" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" JSONB NOT NULL DEFAULT '{}',
    "logoUrl" TEXT,
    "status" "ShopStatus" NOT NULL DEFAULT 'PENDING',
    "ownerId" UUID,
    "countryCode" CHAR(2) NOT NULL DEFAULT 'AE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Shop_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Shop_slug_key" ON "Shop"("slug");
CREATE UNIQUE INDEX "Shop_ownerId_key" ON "Shop"("ownerId");
CREATE INDEX "Shop_status_idx" ON "Shop"("status");

-- AddForeignKey
ALTER TABLE "Shop" ADD CONSTRAINT "Shop_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Products that already exist (local/dev data from before the marketplace) move into one
-- ECO-run shop, so the new column can be NOT NULL. Re-run `pnpm db:seed` afterwards to
-- spread the demo products across the demo shops.
ALTER TABLE "Product" ADD COLUMN "shopId" UUID;

INSERT INTO "Shop" ("id", "slug", "name", "status", "updatedAt")
SELECT gen_random_uuid(), 'eco-house', 'ECO House', 'ACTIVE', CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Product");

UPDATE "Product" SET "shopId" = (SELECT "id" FROM "Shop" WHERE "slug" = 'eco-house')
WHERE "shopId" IS NULL;

ALTER TABLE "Product" ALTER COLUMN "shopId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Product_shopId_idx" ON "Product"("shopId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
