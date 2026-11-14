import { Router } from "express";
import { getUser, listUserPosts, updateMe } from "../controllers/userController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const userRoutes = Router();
userRoutes.patch("/me", updateMe);
userRoutes.get("/:userId/posts", listUserPosts);
userRoutes.get("/:userId", getUser);
