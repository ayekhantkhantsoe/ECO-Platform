-- Stripe Connect accounts (M1) and payouts (M5)
ALTER TABLE "Shop" ADD COLUMN "stripeAccountId" TEXT;
ALTER TABLE "Shop" ADD COLUMN "payoutsEnabled" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "Shop_stripeAccountId_key" ON "Shop"("stripeAccountId");

ALTER TABLE "ShopOrder" ADD COLUMN "paidOutAt" TIMESTAMPTZ(3);
ALTER TABLE "ShopOrder" ADD COLUMN "payoutMinor" INTEGER;
ALTER TABLE "ShopOrder" ADD COLUMN "payoutTransferId" TEXT;
