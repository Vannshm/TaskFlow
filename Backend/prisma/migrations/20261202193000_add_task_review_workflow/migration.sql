-- Add persistent review metadata for the task delivery workflow.
ALTER TABLE "Task"
ADD COLUMN "submittedForReviewAt" TIMESTAMPTZ(3),
ADD COLUMN "reviewedAt" TIMESTAMPTZ(3),
ADD COLUMN "reviewFeedback" TEXT,
ADD COLUMN "reviewedById" UUID;

CREATE INDEX "Task_reviewedById_idx" ON "Task"("reviewedById");

ALTER TABLE "Task"
ADD CONSTRAINT "Task_reviewedById_fkey"
FOREIGN KEY ("reviewedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
