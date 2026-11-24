import { Router } from "express";
import {
    createComment,
    deleteComment,
    editComment,
    listComments,
} from "../controllers/commentController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает все действия с комментариями проверенным JWT. */
export const commentRoutes = Router();
commentRoutes.use(authMiddleware);
commentRoutes.get("/:postId/comments", listComments);
commentRoutes.post("/:postId/comments", createComment);
commentRoutes.patch("/:postId/comments/:commentId", editComment);
commentRoutes.delete("/:postId/comments/:commentId", deleteComment);
