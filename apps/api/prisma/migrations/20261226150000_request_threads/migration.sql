-- Offers chat: threads, messages and quote versions (F01, F07)
CREATE TYPE "RequestType" AS ENUM ('BUNDLE_OFFER', 'SOURCING', 'BUDGET', 'NEGOTIATION');
CREATE TYPE "RequestStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'AWAITING_SHOP', 'AWAITING_CUSTOMER', 'RESOLVED', 'CLOSED');
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'PAID', 'SUPERSEDED', 'EXPIRED', 'REJECTED', 'WITHDRAWN');
CREATE TYPE "MessageFrom" AS ENUM ('CUSTOMER', 'SHOP');

CREATE TABLE "RequestThread" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "type" "RequestType" NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'AWAITING_SHOP',
    "userId" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "items" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "RequestThread_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RequestMessage" (
    "id" UUID NOT NULL,
    "threadId" UUID NOT NULL,
    "from" "MessageFrom" NOT NULL,
    "body" TEXT NOT NULL,
    "proposalMinor" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RequestMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Quote" (
    "id" UUID NOT NULL,
    "threadId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'SENT',
    "items" JSONB NOT NULL,
    "itemsMinor" INTEGER NOT NULL,
    "deliveryMinor" INTEGER NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'AED',
    "note" TEXT NOT NULL DEFAULT '',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "orderId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RequestThread_number_key" ON "RequestThread"("number");
CREATE INDEX "RequestThread_userId_updatedAt_idx" ON "RequestThread"("userId", "updatedAt");
CREATE INDEX "RequestThread_shopId_updatedAt_idx" ON "RequestThread"("shopId", "updatedAt");
CREATE INDEX "RequestMessage_threadId_createdAt_idx" ON "RequestMessage"("threadId", "createdAt");
CREATE UNIQUE INDEX "Quote_threadId_version_key" ON "Quote"("threadId", "version");
CREATE UNIQUE INDEX "Quote_orderId_key" ON "Quote"("orderId");

ALTER TABLE "RequestThread" ADD CONSTRAINT "RequestThread_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RequestThread" ADD CONSTRAINT "RequestThread_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RequestMessage" ADD CONSTRAINT "RequestMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "RequestThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "RequestThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
