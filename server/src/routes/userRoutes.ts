import { Router } from "express";
import { getUser, updateMe } from "../controllers/userController.js";
import { listUserPosts } from "../controllers/postController.js";
import { authMiddleware, optionalAuthMiddleware } from "../middlewares/authMiddleware.js";
import { avatarUpload } from "../middlewares/uploadMiddleware.js";

/** Публичные профили, посты автора и защищённое редактирование своего профиля. */
export const userRoutes = Router();
userRoutes.patch("/me", authMiddleware, avatarUpload, updateMe);
userRoutes.get("/:userId/posts", optionalAuthMiddleware, listUserPosts);
userRoutes.get("/:userId", optionalAuthMiddleware, getUser);
