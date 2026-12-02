import { prisma } from "../../prisma";

const COMMENT_AUTHOR_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
} as const;

const COMMENT_BASE_SELECT = {
  id: true,
  taskId: true,
  parentId: true,
  content: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: COMMENT_AUTHOR_SELECT },
  mentions: {
    select: {
      user: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  },
} as const;

const COMMENT_WITH_REPLIES_SELECT = {
  ...COMMENT_BASE_SELECT,
  replies: {
    orderBy: { createdAt: "asc" },
    select: COMMENT_BASE_SELECT,
  },
} as const;

const MAX_MENTIONS_PER_COMMENT = 20;

export class CommentServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
  ) {
    super(message);
    this.name = "CommentServiceError";
  }
}

async function getAccessibleTask(userId: string, taskId: string) {
  const task = await prisma.task.findFirst({
    where: {
      id: taskId,
      project: { members: { some: { userId } } },
    },
    select: {
      id: true,
      title: true,
      createdById: true,
      assignedToId: true,
      project: { select: { id: true, name: true } },
    },
  });

  if (!task) {
    throw new CommentServiceError(
      "Task not found or you don't have access to it",
      404,
      "TASK_NOT_FOUND",
    );
  }

  return task;
}

export const getMentionableUsers = async (userId: string, taskId: string) => {
  const task = await getAccessibleTask(userId, taskId);
  const members = await prisma.projectMember.findMany({
    where: {
      projectId: task.project.id,
      userId: { not: userId },
    },
    orderBy: { user: { name: "asc" } },
    select: {
      user: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  return members.map((member) => member.user);
};

export const comment = async (
  userId: string,
  taskId: string,
  content: string,
  parentId: string | null = null,
  mentionUserIds: string[] = [],
) => {
  const task = await getAccessibleTask(userId, taskId);
  const normalizedContent = content.trim();

  if (!normalizedContent || normalizedContent.length > 5000) {
    throw new CommentServiceError(
      "Comments must contain between 1 and 5000 characters",
      400,
      "INVALID_COMMENT_CONTENT",
    );
  }

  const uniqueMentionIds = [...new Set(mentionUserIds)];
  if (uniqueMentionIds.length > MAX_MENTIONS_PER_COMMENT) {
    throw new CommentServiceError(
      "You can mention up to " + MAX_MENTIONS_PER_COMMENT + " teammates in one comment",
      400,
      "TOO_MANY_MENTIONS",
    );
  }

  let parentAuthorId: string | null = null;
  if (parentId) {
    // Replies attach to an active top-level comment. One reply level keeps
    // discussion threads easy to scan and prevents deeply nested chains.
    const parent = await prisma.comment.findFirst({
      where: { id: parentId, taskId, parentId: null, deletedAt: null },
      select: { id: true, authorId: true },
    });

    if (!parent) {
      throw new CommentServiceError(
        "The comment you're replying to was not found",
        404,
        "PARENT_COMMENT_NOT_FOUND",
      );
    }
    parentAuthorId = parent.authorId;
  }

  const actor = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true },
  });
  const actorName = actor?.name ?? "A teammate";

  // Keep the comment, mention records, notifications and activity event in
  // one transaction so a failed notification cannot leave a partial comment.
  return prisma.$transaction(async (tx) => {
    if (uniqueMentionIds.length > 0) {
      const projectMembers = await tx.projectMember.findMany({
        where: {
          projectId: task.project.id,
          userId: { in: uniqueMentionIds },
        },
        select: {
          userId: true,
          user: { select: { name: true } },
        },
      });
      if (projectMembers.length !== uniqueMentionIds.length) {
        throw new CommentServiceError(
          "You can only mention members of this project",
          400,
          "INVALID_MENTION_RECIPIENT",
        );
      }
      const missingMentionTokens = projectMembers.filter(({ userId: mentionedUserId, user }) => {
        const slug = user.name.trim().toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "");
        const token = "@" + (slug || "teammate-" + mentionedUserId.slice(0, 8).toLowerCase());
        const tokenPattern = new RegExp("(^|[^a-z0-9-])" + token + "($|[^a-z0-9-])", "i");
        return !tokenPattern.test(normalizedContent);
      });
      if (missingMentionTokens.length > 0) {
        throw new CommentServiceError(
          "Each selected teammate must be mentioned in the comment text",
          400,
          "MENTION_TOKEN_REQUIRED",
        );
      }
    }

    const createdComment = await tx.comment.create({
      data: {
        taskId,
        authorId: userId,
        parentId,
        content: normalizedContent,
        ...(uniqueMentionIds.length > 0 && {
          mentions: {
            create: uniqueMentionIds.map((mentionedUserId) => ({
              userId: mentionedUserId,
            })),
          },
        }),
      },
      select: COMMENT_BASE_SELECT,
    });

    const recipients = new Map<
      string,
      { type: "COMMENT_MENTIONED" | "TASK_COMMENTED"; title: string; message: string }
    >();

    for (const mentionedUserId of uniqueMentionIds) {
      if (mentionedUserId === userId) continue;
      recipients.set(mentionedUserId, {
        type: "COMMENT_MENTIONED",
        title: "You were mentioned",
        message: actorName + " mentioned you in a comment on “" + task.title + "”.",
      });
    }

    // Notify the task creator, assignee and (for replies) the parent author.
    // A direct mention takes precedence so a teammate receives only one item.
    const discussionCandidates = [...new Set([
      task.createdById,
      task.assignedToId,
      parentAuthorId,
    ].filter((recipientId): recipientId is string => Boolean(recipientId)))];
    const activeDiscussionMembers = discussionCandidates.length > 0
      ? await tx.projectMember.findMany({
          where: {
            projectId: task.project.id,
            userId: { in: discussionCandidates },
          },
          select: { userId: true },
        })
      : [];
    for (const { userId: recipientId } of activeDiscussionMembers) {
      if (recipientId === userId || recipients.has(recipientId)) continue;
      recipients.set(recipientId, {
        type: "TASK_COMMENTED",
        title: "New task comment",
        message: actorName + " commented on task “" + task.title + "”.",
      });
    }

    if (recipients.size > 0) {
      await tx.notification.createMany({
        data: [...recipients.entries()].map(([recipientId, notification]) => ({
          userId: recipientId,
          type: notification.type,
          title: notification.title,
          message: notification.message,
          relatedProjectId: task.project.id,
          relatedTaskId: task.id,
        })),
      });
    }

    await tx.activityLog.create({
      data: {
        projectId: task.project.id,
        actorId: userId,
        action: parentId ? "COMMENT_REPLIED" : "COMMENT_CREATED",
        entityType: "COMMENT",
        entityId: createdComment.id,
        metadata: {
          taskId: task.id,
          parentCommentId: parentId,
          mentionedUserIds: uniqueMentionIds,
        },
      },
    });

    return { ...createdComment, isDeleted: false };
  });
};

export const getComment = async (userId: string, taskId: string) => {
  await getAccessibleTask(userId, taskId);

  const comments = await prisma.comment.findMany({
    where: { taskId, parentId: null },
    orderBy: { createdAt: "asc" },
    select: COMMENT_WITH_REPLIES_SELECT,
  });

  // Do not return the original text of a deleted comment. Keep a placeholder
  // row so existing replies retain their context.
  return comments.map((item) => ({
    ...item,
    content: item.deletedAt ? "" : item.content,
    isDeleted: item.deletedAt !== null,
    replies: item.replies.map((reply) => ({
      ...reply,
      content: reply.deletedAt ? "" : reply.content,
      isDeleted: reply.deletedAt !== null,
    })),
  }));
};

export const updateComment = async (
  userId: string,
  taskId: string,
  commentId: string,
  content: string,
) => {
  const task = await getAccessibleTask(userId, taskId);
  const normalizedContent = content.trim();

  if (!normalizedContent || normalizedContent.length > 5000) {
    throw new CommentServiceError(
      "Comments must contain between 1 and 5000 characters",
      400,
      "INVALID_COMMENT_CONTENT",
    );
  }

  const existingComment = await prisma.comment.findFirst({
    where: { id: commentId, taskId, authorId: userId, deletedAt: null },
    select: { id: true },
  });

  if (!existingComment) {
    throw new CommentServiceError(
      "Comment not found or you don't have permission to edit it",
      404,
      "COMMENT_NOT_FOUND",
    );
  }

  const updatedComment = await prisma.comment.update({
    where: { id: commentId },
    data: { content: normalizedContent },
    select: COMMENT_BASE_SELECT,
  });

  await prisma.activityLog.create({
    data: {
      projectId: task.project.id,
      actorId: userId,
      action: "COMMENT_UPDATED",
      entityType: "COMMENT",
      entityId: updatedComment.id,
      metadata: { taskId, parentCommentId: updatedComment.parentId },
    },
  });

  return { ...updatedComment, isDeleted: false };
};

export const deleteComment = async (
  userId: string,
  taskId: string,
  commentId: string,
) => {
  const existingComment = await prisma.comment.findFirst({
    where: {
      id: commentId,
      taskId,
      authorId: userId,
      deletedAt: null,
      task: { project: { members: { some: { userId } } } },
    },
    select: {
      id: true,
      parentId: true,
      task: { select: { id: true, project: { select: { id: true } } } },
    },
  });

  if (!existingComment) {
    throw new CommentServiceError(
      "Comment not found or you don't have permission to delete it",
      404,
      "COMMENT_NOT_FOUND",
    );
  }

  // Soft-delete the text but keep the row, so replies from other teammates
  // remain visible in their original thread.
  await prisma.comment.update({
    where: { id: commentId },
    data: { content: "", deletedAt: new Date() },
  });

  await prisma.activityLog.create({
    data: {
      projectId: existingComment.task.project.id,
      actorId: userId,
      action: "COMMENT_DELETED",
      entityType: "COMMENT",
      entityId: existingComment.id,
      metadata: {
        taskId: existingComment.task.id,
        parentCommentId: existingComment.parentId,
      },
    },
  });

  return { id: existingComment.id };
};
