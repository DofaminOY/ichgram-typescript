import { Router } from "express";
import {
    followUser,
    listFollowers,
    listFollowing,
    unfollowUser,
} from "../controllers/followController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает изменение подписок; списки пользователей остаются публичными. */
export const followRoutes = Router();
followRoutes.put("/:userId/follow", authMiddleware, followUser);
followRoutes.delete("/:userId/follow", authMiddleware, unfollowUser);
followRoutes.get("/:userId/followers", listFollowers);
followRoutes.get("/:userId/following", listFollowing);
