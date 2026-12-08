-- AlterTable
ALTER TABLE "DevPlan" ADD COLUMN     "aiError" TEXT,
ADD COLUMN     "alignment" JSONB,
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "job" TEXT,
ADD COLUMN     "jobStartedAt" TIMESTAMP(3),
ADD COLUMN     "strategyId" TEXT;

-- AlterTable
ALTER TABLE "Objective" ADD COLUMN     "devPlanId" TEXT;

-- CreateTable
CREATE TABLE "ObjectiveDependency" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "objectiveId" TEXT NOT NULL,
    "dependsOnId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ObjectiveDependency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Blocker" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "objectiveId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "Blocker_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ObjectiveDependency_orgId_idx" ON "ObjectiveDependency"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "ObjectiveDependency_objectiveId_dependsOnId_key" ON "ObjectiveDependency"("objectiveId", "dependsOnId");

-- CreateIndex
CREATE INDEX "Blocker_orgId_idx" ON "Blocker"("orgId");

-- CreateIndex
CREATE INDEX "Blocker_objectiveId_idx" ON "Blocker"("objectiveId");

-- AddForeignKey
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_devPlanId_fkey" FOREIGN KEY ("devPlanId") REFERENCES "DevPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObjectiveDependency" ADD CONSTRAINT "ObjectiveDependency_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObjectiveDependency" ADD CONSTRAINT "ObjectiveDependency_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "Objective"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObjectiveDependency" ADD CONSTRAINT "ObjectiveDependency_dependsOnId_fkey" FOREIGN KEY ("dependsOnId") REFERENCES "Objective"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Blocker" ADD CONSTRAINT "Blocker_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Blocker" ADD CONSTRAINT "Blocker_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "Objective"("id") ON DELETE CASCADE ON UPDATE CASCADE;

