import express from "express";
import { authMiddleware } from "../../middleware/auth.middleware";
import {
  CreateProjectFeature,
  DeleteProjectFeature,
  GetProjectFeatures,
  ReorderProjectFeatures,
  UpdateProjectFeature,
} from "./feature.controller";

const route = express.Router();

route.get("/projects/:projectId", authMiddleware, GetProjectFeatures);
route.post("/projects/:projectId", authMiddleware, CreateProjectFeature);
route.patch("/projects/:projectId/reorder", authMiddleware, ReorderProjectFeatures);
route.patch("/projects/:projectId/:featureId", authMiddleware, UpdateProjectFeature);
route.delete("/projects/:projectId/:featureId", authMiddleware, DeleteProjectFeature);

export default route;
