import { prisma } from "../../prisma";
import { createActivity } from "../activity/activity.service";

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
  createdAt: true,
  updatedAt: true,
  author: {
    select: COMMENT_AUTHOR_SELECT,
  },
} as const;

const COMMENT_WITH_REPLIES_SELECT = {
  ...COMMENT_BASE_SELECT,
  replies: {
    orderBy: {
      createdAt: "asc",
    },
    select: COMMENT_BASE_SELECT,
  },
} as const;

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
      project: {
        members: {
          some: { userId },
        },
      },
    },
    select: {
      id: true,
      project: {
        select: {
          id: true,
          name: true,
        },
      },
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

export const comment = async (
  userId: string,
  taskId: string,
  content: string,
  parentId: string | null = null,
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

  if (parentId) {
    // Replies attach to a top-level comment. Keeping one reply level makes
    // threads easy to scan and prevents deeply nested conversations.
    const parent = await prisma.comment.findFirst({
      where: {
        id: parentId,
        taskId,
        parentId: null,
      },
      select: { id: true },
    });

    if (!parent) {
      throw new CommentServiceError(
        "The comment you're replying to was not found",
        404,
        "PARENT_COMMENT_NOT_FOUND",
      );
    }
  }

  const createdComment = await prisma.comment.create({
    data: {
      taskId,
      authorId: userId,
      parentId,
      content: normalizedContent,
    },
    select: COMMENT_BASE_SELECT,
  });

  await createActivity({
    projectId: task.project.id,
    actorId: userId,
    action: parentId ? "COMMENT_REPLIED" : "COMMENT_CREATED",
    entityType: "COMMENT",
    entityId: createdComment.id,
    metadata: {
      commentContent: createdComment.content,
      taskId: task.id,
      parentCommentId: parentId,
    },
  });

  return createdComment;
};

export const getComment = async (userId: string, taskId: string) => {
  await getAccessibleTask(userId, taskId);

  return prisma.comment.findMany({
    where: {
      taskId,
      parentId: null,
    },
    orderBy: {
      createdAt: "asc",
    },
    select: COMMENT_WITH_REPLIES_SELECT,
  });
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
    where: {
      id: commentId,
      taskId,
      authorId: userId,
    },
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

  await createActivity({
    projectId: task.project.id,
    actorId: userId,
    action: "COMMENT_UPDATED",
    entityType: "COMMENT",
    entityId: updatedComment.id,
    metadata: {
      commentContent: updatedComment.content,
      taskId,
      parentCommentId: updatedComment.parentId,
    },
  });

  return updatedComment;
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
      task: {
        project: {
          members: {
            some: { userId },
          },
        },
      },
    },
    select: {
      id: true,
      content: true,
      parentId: true,
      task: {
        select: {
          id: true,
          project: {
            select: { id: true },
          },
        },
      },
    },
  });

  if (!existingComment) {
    throw new CommentServiceError(
      "Comment not found or you don't have permission to delete it",
      404,
      "COMMENT_NOT_FOUND",
    );
  }

  // The schema cascades replies when a root comment is deleted. The UI
  // confirms this when a thread already contains replies.
  await prisma.comment.delete({
    where: { id: commentId },
  });

  await createActivity({
    projectId: existingComment.task.project.id,
    actorId: userId,
    action: "COMMENT_DELETED",
    entityType: "COMMENT",
    entityId: existingComment.id,
    metadata: {
      commentContent: existingComment.content,
      taskId: existingComment.task.id,
      parentCommentId: existingComment.parentId,
    },
  });

  return { id: existingComment.id };
};
