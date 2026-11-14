import { Router } from "express";
import { followUser, listFollowers, listFollowing, unfollowUser } from "../controllers/followController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const followRoutes = Router();
followRoutes.put("/:userId/follow", followUser);
followRoutes.delete("/:userId/follow", unfollowUser);
followRoutes.get("/:userId/followers", listFollowers);
followRoutes.get("/:userId/following", listFollowing);
