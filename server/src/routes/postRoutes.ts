import { Router } from "express";
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { postImageUpload } from "../middlewares/postUploadMiddleware.js";
import {
    createPost,
    deletePost,
    editPost,
    explorePosts,
    getPost,
    listPosts,
} from "../controllers/postController.js";

/** Группирует публикации и проверяет JWT для всех действий в приложении. */
export const postRoutes = Router();
postRoutes.use(authMiddleware);
postRoutes.get("/explore", explorePosts);
postRoutes.get("/", listPosts);
postRoutes.post("/", postImageUpload, createPost);
postRoutes.get("/:postId", getPost);
postRoutes.patch("/:postId", postImageUpload, editPost);
postRoutes.delete("/:postId", deletePost);
