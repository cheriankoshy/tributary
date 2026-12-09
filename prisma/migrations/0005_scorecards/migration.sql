-- AlterTable
ALTER TABLE "DonorDataset" ADD COLUMN     "signals" JSONB;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "actionKey" TEXT,
ADD COLUMN     "donorRef" TEXT;

-- CreateIndex
CREATE INDEX "Task_orgId_donorRef_idx" ON "Task"("orgId", "donorRef");

