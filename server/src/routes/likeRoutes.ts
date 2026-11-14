import { Router } from "express";
import { addLike, listLikes, removeLike } from "../controllers/likeController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const likeRoutes = Router();
likeRoutes.put("/:postId/like", addLike);
likeRoutes.delete("/:postId/like", removeLike);
likeRoutes.get("/:postId/likes", listLikes);
