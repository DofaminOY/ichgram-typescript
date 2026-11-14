import { Router } from "express";
import { createPost, deletePost, editPost, explorePosts, getPost, listPosts } from "../controllers/postController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const postRoutes = Router();
postRoutes.get("/explore", explorePosts);
postRoutes.get("/", listPosts);
postRoutes.post("/", createPost);
postRoutes.get("/:postId", getPost);
postRoutes.patch("/:postId", editPost);
postRoutes.delete("/:postId", deletePost);
