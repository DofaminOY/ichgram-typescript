import { Router } from "express";
import { createComment, listComments } from "../controllers/commentController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает просмотр и создание комментариев проверенным JWT. */
export const commentRoutes = Router();
commentRoutes.get("/:postId/comments", authMiddleware, listComments);
commentRoutes.post("/:postId/comments", authMiddleware, createComment);
