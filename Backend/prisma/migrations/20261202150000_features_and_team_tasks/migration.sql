-- Promote the existing milestone records to Features without copying or recreating rows.
-- This preserves every existing feature ID and every Task-to-Feature association.

ALTER TYPE "ActivityEntityType" ADD VALUE 'FEATURE';

ALTER TABLE "ProjectMilestone" RENAME TO "ProjectFeature";
ALTER TABLE "ProjectFeature" RENAME CONSTRAINT "ProjectMilestone_pkey" TO "ProjectFeature_pkey";
ALTER TABLE "ProjectFeature" RENAME CONSTRAINT "ProjectMilestone_projectId_fkey" TO "ProjectFeature_projectId_fkey";
ALTER TABLE "ProjectFeature" RENAME CONSTRAINT "ProjectMilestone_createdById_fkey" TO "ProjectFeature_createdById_fkey";
ALTER INDEX "ProjectMilestone_projectId_position_idx" RENAME TO "ProjectFeature_projectId_position_idx";

ALTER TABLE "Task" RENAME COLUMN "milestoneId" TO "featureId";
ALTER TABLE "Task" RENAME CONSTRAINT "Task_milestoneId_fkey" TO "Task_featureId_fkey";
ALTER INDEX "Task_projectId_milestoneId_idx" RENAME TO "Task_projectId_featureId_idx";

-- Existing milestones had no owning team, so their migrated Features remain
-- unassigned. Existing Tasks likewise remain unassigned to a team; no team is
-- inferred from an assignee or from a milestone.
ALTER TABLE "ProjectFeature" ADD COLUMN "teamId" UUID;
ALTER TABLE "Task" ADD COLUMN "teamId" UUID;

CREATE INDEX "ProjectFeature_teamId_idx" ON "ProjectFeature"("teamId");
CREATE INDEX "Task_projectId_teamId_idx" ON "Task"("projectId", "teamId");

ALTER TABLE "ProjectFeature"
ADD CONSTRAINT "ProjectFeature_teamId_fkey"
FOREIGN KEY ("teamId") REFERENCES "ProjectTeam"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Task"
ADD CONSTRAINT "Task_teamId_fkey"
FOREIGN KEY ("teamId") REFERENCES "ProjectTeam"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
