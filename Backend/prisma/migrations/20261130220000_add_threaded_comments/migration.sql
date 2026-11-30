-- Add support for replies while keeping existing comments as top-level threads.
ALTER TABLE "Comment"
ADD COLUMN "parentId" UUID,
ADD COLUMN "deletedAt" TIMESTAMPTZ(3);

-- Replies are loaded by parent in chronological order.
CREATE INDEX "Comment_parentId_createdAt_idx"
ON "Comment"("parentId", "createdAt");

-- Physical task deletion still removes its complete discussion; application-level
-- comment deletion is soft so teammates' replies remain in the thread.
ALTER TABLE "Comment"
ADD CONSTRAINT "Comment_parentId_fkey"
FOREIGN KEY ("parentId")
REFERENCES "Comment"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;
