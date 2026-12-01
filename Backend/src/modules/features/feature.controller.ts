import type { NextFunction, RequestHandler, Response } from "express";
import {
  createProjectFeature,
  deleteProjectFeature,
  getProjectFeatures,
  reorderProjectFeatures,
  updateProjectFeature,
  FeatureServiceError,
} from "./feature.service";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const getUuidParam = (value: unknown): string | null =>
  typeof value === "string" && UUID_PATTERN.test(value.trim()) ? value.trim() : null;
const isRequestBody = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const handleFeatureError = (error: unknown, res: Response, next: NextFunction) => {
  if (error instanceof FeatureServiceError) {
    return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code });
  }
  return next(error);
};

export const GetProjectFeatures: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
    if (!projectId) return res.status(400).json({ success: false, message: "Invalid project ID" });
    const features = await getProjectFeatures(userId, projectId);
    return res.status(200).json({ success: true, message: "Project features fetched successfully", data: features });
  } catch (error) {
    return handleFeatureError(error, res, next);
  }
};

export const CreateProjectFeature: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
    if (!projectId) return res.status(400).json({ success: false, message: "Invalid project ID" });
    if (!isRequestBody(req.body) || typeof req.body.name !== "string") {
      return res.status(400).json({ success: false, message: "Feature name is required" });
    }
    if (req.body.description !== undefined && req.body.description !== null && typeof req.body.description !== "string") {
      return res.status(400).json({ success: false, message: "Feature description must be text" });
    }
    if (req.body.teamId !== undefined && req.body.teamId !== null &&
      (typeof req.body.teamId !== "string" || !UUID_PATTERN.test(req.body.teamId))) {
      return res.status(400).json({ success: false, message: "Invalid owning team ID" });
    }
    const feature = await createProjectFeature(userId, projectId, {
      name: req.body.name,
      ...(req.body.description !== undefined
        ? { description: req.body.description as string | null }
        : {}),
      ...(req.body.teamId !== undefined
        ? { teamId: req.body.teamId as string | null }
        : {}),
    });
    return res.status(201).json({ success: true, message: "Feature created successfully", data: feature });
  } catch (error) {
    return handleFeatureError(error, res, next);
  }
};

export const UpdateProjectFeature: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);
    const featureId = getUuidParam(req.params.featureId);
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
    if (!projectId || !featureId) return res.status(400).json({ success: false, message: "Invalid project or feature ID" });
    if (!isRequestBody(req.body)) return res.status(400).json({ success: false, message: "Invalid request body" });

    const allowedFields = ["name", "description", "teamId"];
    const invalidFields = Object.keys(req.body).filter((field) => !allowedFields.includes(field));
    if (invalidFields.length) return res.status(400).json({ success: false, message: `Invalid fields: ${invalidFields.join(", ")}` });
    if (req.body.name !== undefined && typeof req.body.name !== "string") {
      return res.status(400).json({ success: false, message: "Feature name must be text" });
    }
    if (req.body.description !== undefined && req.body.description !== null && typeof req.body.description !== "string") {
      return res.status(400).json({ success: false, message: "Feature description must be text" });
    }
    if (req.body.teamId !== undefined && req.body.teamId !== null &&
      (typeof req.body.teamId !== "string" || !UUID_PATTERN.test(req.body.teamId))) {
      return res.status(400).json({ success: false, message: "Invalid owning team ID" });
    }

    const feature = await updateProjectFeature(userId, projectId, featureId, {
      ...(req.body.name !== undefined ? { name: req.body.name as string } : {}),
      ...(req.body.description !== undefined ? { description: req.body.description as string | null } : {}),
      ...(req.body.teamId !== undefined ? { teamId: req.body.teamId as string | null } : {}),
    });
    return res.status(200).json({ success: true, message: "Feature updated successfully", data: feature });
  } catch (error) {
    return handleFeatureError(error, res, next);
  }
};

export const DeleteProjectFeature: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);
    const featureId = getUuidParam(req.params.featureId);
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
    if (!projectId || !featureId) return res.status(400).json({ success: false, message: "Invalid project or feature ID" });
    const deleted = await deleteProjectFeature(userId, projectId, featureId);
    return res.status(200).json({ success: true, message: "Feature deleted successfully. Its tasks remain in the project without a feature.", data: deleted });
  } catch (error) {
    return handleFeatureError(error, res, next);
  }
};

export const ReorderProjectFeatures: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    const projectId = getUuidParam(req.params.projectId);
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
    if (!projectId) return res.status(400).json({ success: false, message: "Invalid project ID" });
    if (!isRequestBody(req.body) || !Array.isArray(req.body.orderedIds) ||
      !req.body.orderedIds.every((id) => typeof id === "string" && UUID_PATTERN.test(id))) {
      return res.status(400).json({ success: false, message: "Invalid feature order" });
    }
    const features = await reorderProjectFeatures(userId, projectId, req.body.orderedIds as string[]);
    return res.status(200).json({ success: true, message: "Features reordered successfully", data: features });
  } catch (error) {
    return handleFeatureError(error, res, next);
  }
};
