import express from "express";
import {
  Comment,
  GetComment,
  GetMentionableUsers,
  UpdateComment,
  DeleteComment,
} from "./comment.controller";
import { authMiddleware } from "../../middleware/auth.middleware";

const route = express.Router();

route.get("/tasks/:taskId/comments/mentionable-users", authMiddleware, GetMentionableUsers);
route.post("/tasks/:taskId/comments", authMiddleware, Comment);
route.get("/tasks/:taskId/comments", authMiddleware, GetComment);
route.patch("/tasks/:taskId/comments/:commentId", authMiddleware, UpdateComment);
route.delete("/tasks/:taskId/comments/:commentId", authMiddleware, DeleteComment);

export default route;
