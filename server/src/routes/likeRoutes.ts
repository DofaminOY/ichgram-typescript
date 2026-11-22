import { Router } from "express";
import { addLike, listLikes, removeLike } from "../controllers/likeController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает лайки и список пользователей проверенным JWT. */
export const likeRoutes = Router();
likeRoutes.put("/:postId/like", authMiddleware, addLike);
likeRoutes.delete("/:postId/like", authMiddleware, removeLike);
likeRoutes.get("/:postId/likes", authMiddleware, listLikes);
