import type { RequestHandler } from "express";
import {
  comment,
  getComment,
  updateComment,
  deleteComment,
  getMentionableUsers,
} from "./comment.service";

const MAX_COMMENT_LENGTH = 5000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRequestBody(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateContent(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized || normalized.length > MAX_COMMENT_LENGTH) return null;
  return normalized;
}

function getUuidParam(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && UUID_PATTERN.test(normalized) ? normalized : null;
}

function validateMentionUserIds(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) return null;
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !UUID_PATTERN.test(item.trim())) return null;
    ids.push(item.trim());
  }
  return [...new Set(ids)];
}

export const GetMentionableUsers: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const taskId = getUuidParam(req.params.taskId);
    if (!taskId) return res.status(400).json({ success: false, message: "Invalid task ID" });

    const users = await getMentionableUsers(userId, taskId);
    return res.status(200).json({
      success: true,
      message: "Mentionable project members fetched successfully",
      data: users,
    });
  } catch (error) {
    next(error);
  }
};

export const Comment: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const taskId = getUuidParam(req.params.taskId);
    if (!taskId) {
      return res.status(400).json({ success: false, message: "Invalid task ID" });
    }

    if (!isRequestBody(req.body)) {
      return res.status(400).json({ success: false, message: "Invalid request body" });
    }

    const content = validateContent(req.body.content);
    if (!content) {
      return res.status(400).json({
        success: false,
        message: `Comment text is required and must be no longer than ${MAX_COMMENT_LENGTH} characters`,
      });
    }

    const parentId = req.body.parentId;
    if (
      parentId !== undefined &&
      parentId !== null &&
      (typeof parentId !== "string" || !UUID_PATTERN.test(parentId.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid parent comment ID",
      });
    }

    const mentionUserIds = validateMentionUserIds(req.body.mentionUserIds);
    if (!mentionUserIds) {
      return res.status(400).json({
        success: false,
        message: "Mention recipients must be a list of up to 20 valid user IDs",
      });
    }

    const createdComment = await comment(
      userId,
      taskId,
      content,
      typeof parentId === "string" ? parentId.trim() : null,
      mentionUserIds,
    );

    return res.status(201).json({
      success: true,
      message: parentId ? "Reply added successfully" : "Comment added successfully",
      data: createdComment,
    });
  } catch (error) {
    next(error);
  }
};

export const GetComment: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const taskId = getUuidParam(req.params.taskId);
    if (!taskId) {
      return res.status(400).json({ success: false, message: "Invalid task ID" });
    }

    const comments = await getComment(userId, taskId);
    return res.status(200).json({
      success: true,
      message: "Comments fetched successfully",
      data: comments,
    });
  } catch (error) {
    next(error);
  }
};

export const UpdateComment: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const taskId = getUuidParam(req.params.taskId);
    const commentId = getUuidParam(req.params.commentId);
    if (!taskId || !commentId) {
      return res.status(400).json({
        success: false,
        message: "Invalid task or comment ID",
      });
    }

    if (!isRequestBody(req.body)) {
      return res.status(400).json({ success: false, message: "Invalid request body" });
    }

    const content = validateContent(req.body.content);
    if (!content) {
      return res.status(400).json({
        success: false,
        message: `Comment text is required and must be no longer than ${MAX_COMMENT_LENGTH} characters`,
      });
    }

    const updatedComment = await updateComment(userId, taskId, commentId, content);
    return res.status(200).json({
      success: true,
      message: "Comment updated successfully",
      data: updatedComment,
    });
  } catch (error) {
    next(error);
  }
};

export const DeleteComment: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const taskId = getUuidParam(req.params.taskId);
    const commentId = getUuidParam(req.params.commentId);
    if (!taskId || !commentId) {
      return res.status(400).json({
        success: false,
        message: "Invalid task or comment ID",
      });
    }

    const deletedComment = await deleteComment(userId, taskId, commentId);
    return res.status(200).json({
      success: true,
      message: "Comment deleted successfully",
      data: deletedComment,
    });
  } catch (error) {
    next(error);
  }
};
