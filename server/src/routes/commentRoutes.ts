import { Router } from "express";
import { createComment, listComments } from "../controllers/commentController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const commentRoutes = Router();
commentRoutes.get("/:postId/comments", listComments);
commentRoutes.post("/:postId/comments", createComment);
