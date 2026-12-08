-- CreateTable
CREATE TABLE "DonorDataset" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fiscalYearEndMonth" INTEGER NOT NULL DEFAULT 12,
    "status" TEXT NOT NULL DEFAULT 'uploading',
    "error" TEXT,
    "giftCount" INTEGER NOT NULL DEFAULT 0,
    "hasChannel" BOOLEAN NOT NULL DEFAULT false,
    "hasRecurring" BOOLEAN NOT NULL DEFAULT false,
    "hasDonorType" BOOLEAN NOT NULL DEFAULT false,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "expenses" JSONB,
    "analysis" JSONB,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DonorDataset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DonorGift" (
    "id" SERIAL NOT NULL,
    "datasetId" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "date" DATE NOT NULL,
    "channel" TEXT,
    "recurring" BOOLEAN,
    "donorType" TEXT,

    CONSTRAINT "DonorGift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DonorDataset_orgId_createdAt_idx" ON "DonorDataset"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "DonorGift_datasetId_idx" ON "DonorGift"("datasetId");

-- AddForeignKey
ALTER TABLE "DonorDataset" ADD CONSTRAINT "DonorDataset_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DonorGift" ADD CONSTRAINT "DonorGift_datasetId_fkey" FOREIGN KEY ("datasetId") REFERENCES "DonorDataset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

