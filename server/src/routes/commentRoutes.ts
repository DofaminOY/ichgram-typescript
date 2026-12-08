import { Router } from "express";
import {
    createComment,
    deleteComment,
    editComment,
    listComments,
    getComment,
    setCommentLike,
} from "../controllers/commentController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает все действия с комментариями проверенным JWT. */
export const commentRoutes = Router();
commentRoutes.use(authMiddleware);
commentRoutes.get("/:postId/comments", listComments);
commentRoutes.post("/:postId/comments", createComment);
commentRoutes.get("/:postId/comments/:commentId", getComment);
commentRoutes.put("/:postId/comments/:commentId/like", setCommentLike);
commentRoutes.delete("/:postId/comments/:commentId/like", setCommentLike);
commentRoutes.patch("/:postId/comments/:commentId", editComment);
commentRoutes.delete("/:postId/comments/:commentId", deleteComment);
