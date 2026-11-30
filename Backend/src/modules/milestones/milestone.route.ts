import express from "express";
import { authMiddleware } from "../../middleware/auth.middleware";
import {
  CreateProjectMilestone,
  DeleteProjectMilestone,
  GetProjectMilestones,
  ReorderProjectMilestones,
  UpdateProjectMilestone,
} from "./milestone.controller";

const route = express.Router();

route.get("/projects/:projectId", authMiddleware, GetProjectMilestones);
route.post("/projects/:projectId", authMiddleware, CreateProjectMilestone);
route.patch("/projects/:projectId/reorder", authMiddleware, ReorderProjectMilestones);
route.patch("/projects/:projectId/:milestoneId", authMiddleware, UpdateProjectMilestone);
route.delete("/projects/:projectId/:milestoneId", authMiddleware, DeleteProjectMilestone);

export default route;
