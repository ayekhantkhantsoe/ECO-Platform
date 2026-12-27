-- AlterTable
ALTER TABLE "ShopOrder" ADD COLUMN     "cancelledAt" TIMESTAMPTZ(3),
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelRefundId" TEXT;

-- AlterTable
ALTER TABLE "ReturnRequest" ADD COLUMN     "restocked" BOOLEAN NOT NULL DEFAULT false;
