import type { NextFunction, RequestHandler, Response } from "express";
import {
  createProjectMilestone,
  deleteProjectMilestone,
  getProjectMilestones,
  reorderProjectMilestones,
  updateProjectMilestone,
  MilestoneServiceError,
} from "./milestone.service";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const getUuidParam = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && UUID_PATTERN.test(normalized) ? normalized : null;
};

const isRequestBody = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const handleMilestoneError = (
  error: unknown,
  res: Response,
  next: NextFunction,
) => {
  if (error instanceof MilestoneServiceError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
      code: error.code,
    });
    return;
  }

  next(error);
};

export const GetProjectMilestones: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    if (!projectId) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }

    const milestones = await getProjectMilestones(userId, projectId);
    return res.status(200).json({
      success: true,
      message: "Project milestones fetched successfully",
      data: milestones,
    });
  } catch (error) {
    handleMilestoneError(error, res, next);
  }
};

export const CreateProjectMilestone: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    if (!projectId) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }
    if (!isRequestBody(req.body) || typeof req.body.name !== "string") {
      return res.status(400).json({ success: false, message: "Milestone name is required" });
    }
    if (
      req.body.description !== undefined &&
      req.body.description !== null &&
      typeof req.body.description !== "string"
    ) {
      return res.status(400).json({ success: false, message: "Invalid milestone description" });
    }

    const milestone = await createProjectMilestone(
      userId,
      projectId,
      req.body.name,
      req.body.description as string | null | undefined,
    );

    return res.status(201).json({
      success: true,
      message: "Milestone created successfully",
      data: milestone,
    });
  } catch (error) {
    handleMilestoneError(error, res, next);
  }
};

export const UpdateProjectMilestone: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);
    const milestoneId = getUuidParam(req.params.milestoneId);

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    if (!projectId || !milestoneId) {
      return res.status(400).json({ success: false, message: "Invalid project or milestone ID" });
    }
    if (!isRequestBody(req.body)) {
      return res.status(400).json({ success: false, message: "Invalid request body" });
    }

    const allowedFields = ["name", "description"];
    const invalidFields = Object.keys(req.body).filter((field) => !allowedFields.includes(field));
    if (invalidFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid fields: ${invalidFields.join(", ")}`,
      });
    }
    if (req.body.name !== undefined && typeof req.body.name !== "string") {
      return res.status(400).json({ success: false, message: "Invalid milestone name" });
    }
    if (
      req.body.description !== undefined &&
      req.body.description !== null &&
      typeof req.body.description !== "string"
    ) {
      return res.status(400).json({ success: false, message: "Invalid milestone description" });
    }

    const milestone = await updateProjectMilestone(userId, projectId, milestoneId, {
      ...(req.body.name !== undefined ? { name: req.body.name as string } : {}),
      ...(req.body.description !== undefined
        ? { description: req.body.description as string | null }
        : {}),
    });

    return res.status(200).json({
      success: true,
      message: "Milestone updated successfully",
      data: milestone,
    });
  } catch (error) {
    handleMilestoneError(error, res, next);
  }
};

export const DeleteProjectMilestone: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);
    const milestoneId = getUuidParam(req.params.milestoneId);

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    if (!projectId || !milestoneId) {
      return res.status(400).json({ success: false, message: "Invalid project or milestone ID" });
    }

    const deleted = await deleteProjectMilestone(userId, projectId, milestoneId);
    return res.status(200).json({
      success: true,
      message: "Milestone deleted successfully. Its tasks were kept unassigned.",
      data: deleted,
    });
  } catch (error) {
    handleMilestoneError(error, res, next);
  }
};

export const ReorderProjectMilestones: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    if (!projectId) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }
    if (
      !isRequestBody(req.body) ||
      !Array.isArray(req.body.orderedIds) ||
      !req.body.orderedIds.every((id): id is string => typeof id === "string" && UUID_PATTERN.test(id))
    ) {
      return res.status(400).json({ success: false, message: "Invalid milestone order" });
    }

    const milestones = await reorderProjectMilestones(userId, projectId, req.body.orderedIds);
    return res.status(200).json({
      success: true,
      message: "Milestones reordered successfully",
      data: milestones,
    });
  } catch (error) {
    handleMilestoneError(error, res, next);
  }
};
