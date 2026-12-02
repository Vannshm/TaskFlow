-- Persist comment mentions so they remain attached to the comment and can be notified reliably.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'COMMENT_MENTIONED';

CREATE TABLE "CommentMention" (
    "commentId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommentMention_pkey" PRIMARY KEY ("commentId", "userId")
);

CREATE INDEX "CommentMention_userId_createdAt_idx"
ON "CommentMention"("userId", "createdAt");

ALTER TABLE "CommentMention"
ADD CONSTRAINT "CommentMention_commentId_fkey"
FOREIGN KEY ("commentId") REFERENCES "Comment"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CommentMention"
ADD CONSTRAINT "CommentMention_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
