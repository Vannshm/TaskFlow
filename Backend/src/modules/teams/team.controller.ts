import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  addProjectTeamMember,
  createProjectTeam,
  deleteProjectTeam,
  getProjectTeams,
  removeProjectTeamMember,
  TeamServiceError,
  updateProjectTeam,
} from "./team.service";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const handleError = (error: unknown, res: Response, next: NextFunction) => {
  if (error instanceof TeamServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
  return next(error);
};

const validateIds = (projectId: unknown, teamId?: unknown) => {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return false;
  if (teamId !== undefined && (typeof teamId !== "string" || !UUID_PATTERN.test(teamId))) return false;
  return true;
};

export const GetProjectTeams: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const { projectId } = req.params;
    if (!validateIds(projectId)) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }

    const teams = await getProjectTeams(userId, projectId);
    return res.status(200).json({
      success: true,
      message: "Project teams fetched successfully",
      data: teams,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

export const CreateProjectTeam: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const { projectId } = req.params;
    if (!validateIds(projectId)) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }

    const { name, description, leadUserId } = req.body ?? {};
    if (typeof name !== "string") {
      return res.status(400).json({ success: false, message: "Team name is required" });
    }
    if (description !== undefined && description !== null && typeof description !== "string") {
      return res.status(400).json({ success: false, message: "Team description must be text" });
    }
    if (leadUserId !== undefined && leadUserId !== null &&
        (typeof leadUserId !== "string" || !UUID_PATTERN.test(leadUserId))) {
      return res.status(400).json({ success: false, message: "Invalid team lead ID" });
    }

    const team = await createProjectTeam(userId, projectId, { name, description, leadUserId });
    return res.status(201).json({
      success: true,
      message: "Project team created successfully",
      data: team,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

export const UpdateProjectTeam: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const { projectId, teamId } = req.params;
    if (!validateIds(projectId, teamId)) {
      return res.status(400).json({ success: false, message: "Invalid project or team ID" });
    }

    const { name, description, leadUserId } = req.body ?? {};
    if (name !== undefined && typeof name !== "string") {
      return res.status(400).json({ success: false, message: "Team name must be text" });
    }
    if (description !== undefined && description !== null && typeof description !== "string") {
      return res.status(400).json({ success: false, message: "Team description must be text" });
    }
    if (leadUserId !== undefined && leadUserId !== null &&
        (typeof leadUserId !== "string" || !UUID_PATTERN.test(leadUserId))) {
      return res.status(400).json({ success: false, message: "Invalid team lead ID" });
    }

    const team = await updateProjectTeam(userId, projectId, teamId, {
      name,
      description,
      leadUserId,
    });
    return res.status(200).json({
      success: true,
      message: "Project team updated successfully",
      data: team,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

export const DeleteProjectTeam: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const { projectId, teamId } = req.params;
    if (!validateIds(projectId, teamId)) {
      return res.status(400).json({ success: false, message: "Invalid project or team ID" });
    }

    const result = await deleteProjectTeam(userId, projectId, teamId);
    return res.status(200).json({
      success: true,
      message: "Project team deleted successfully",
      data: result,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

export const AddProjectTeamMember: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const { projectId, teamId } = req.params;
    if (!validateIds(projectId, teamId)) {
      return res.status(400).json({ success: false, message: "Invalid project or team ID" });
    }

    const { memberUserId } = req.body ?? {};
    if (typeof memberUserId !== "string" || !UUID_PATTERN.test(memberUserId)) {
      return res.status(400).json({ success: false, message: "Invalid project member ID" });
    }

    const team = await addProjectTeamMember(userId, projectId, teamId, memberUserId);
    return res.status(200).json({
      success: true,
      message: "Member added to the team successfully",
      data: team,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

export const RemoveProjectTeamMember: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const { projectId, teamId, memberUserId } = req.params;
    if (!validateIds(projectId, teamId) ||
        typeof memberUserId !== "string" || !UUID_PATTERN.test(memberUserId)) {
      return res.status(400).json({ success: false, message: "Invalid project, team, or member ID" });
    }

    const team = await removeProjectTeamMember(userId, projectId, teamId, memberUserId);
    return res.status(200).json({
      success: true,
      message: "Member removed from the team successfully",
      data: team,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};
