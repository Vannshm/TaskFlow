import express from "express";
import { authMiddleware } from "../../middleware/auth.middleware";
import {
  AddProjectTeamMember,
  CreateProjectTeam,
  DeleteProjectTeam,
  GetProjectTeams,
  RemoveProjectTeamMember,
  UpdateProjectTeam,
} from "./team.controller";

const route = express.Router();

route.get("/projects/:projectId", authMiddleware, GetProjectTeams);
route.post("/projects/:projectId", authMiddleware, CreateProjectTeam);
route.patch("/projects/:projectId/:teamId", authMiddleware, UpdateProjectTeam);
route.delete("/projects/:projectId/:teamId", authMiddleware, DeleteProjectTeam);
route.post("/projects/:projectId/:teamId/members", authMiddleware, AddProjectTeamMember);
route.delete(
  "/projects/:projectId/:teamId/members/:memberUserId",
  authMiddleware,
  RemoveProjectTeamMember,
);

export default route;
