import { Router } from "express";
import { getUser, listUserPosts, updateMe } from "../controllers/userController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { avatarUpload } from "../middlewares/uploadMiddleware.js";

/** Группирует маршруты профиля и защищает изменение собственных данных. */
export const userRoutes = Router();
userRoutes.patch("/me", authMiddleware, avatarUpload, updateMe);
userRoutes.get("/:userId/posts", listUserPosts);
userRoutes.get("/:userId", getUser);
