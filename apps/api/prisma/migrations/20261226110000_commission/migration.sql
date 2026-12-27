-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "commissionRateBps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "commissionMinor" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ReturnRequest" ADD COLUMN     "commissionReversedMinor" INTEGER NOT NULL DEFAULT 0;
