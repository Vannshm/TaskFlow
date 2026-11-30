-- CreateTable
CREATE TABLE "ProjectMilestone" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ProjectMilestone_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "milestoneId" UUID;

-- CreateIndex
CREATE INDEX "ProjectMilestone_projectId_position_idx"
ON "ProjectMilestone"("projectId", "position");

-- CreateIndex
CREATE INDEX "Task_projectId_milestoneId_idx"
ON "Task"("projectId", "milestoneId");

-- AddForeignKey
ALTER TABLE "ProjectMilestone"
ADD CONSTRAINT "ProjectMilestone_projectId_fkey"
FOREIGN KEY ("projectId") REFERENCES "Project"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMilestone"
ADD CONSTRAINT "ProjectMilestone_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task"
ADD CONSTRAINT "Task_milestoneId_fkey"
FOREIGN KEY ("milestoneId") REFERENCES "ProjectMilestone"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
