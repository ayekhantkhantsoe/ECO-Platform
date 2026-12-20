-- AlterTable
ALTER TABLE "Address" ADD COLUMN     "area" TEXT,
ADD COLUMN     "label" TEXT,
ADD COLUMN     "landmark" TEXT,
ALTER COLUMN "city" DROP NOT NULL,
ALTER COLUMN "line1" DROP NOT NULL;

-- AlterTable
ALTER TABLE "CartItem" ADD COLUMN     "addedPriceMinor" INTEGER,
ADD COLUMN     "savedForLater" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "brand" TEXT,
ADD COLUMN     "images" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "priceFromMinor" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ProductVariant" ADD COLUMN     "compareAtMinor" INTEGER;

-- CreateIndex
CREATE INDEX "Product_status_createdAt_idx" ON "Product"("status", "createdAt");
