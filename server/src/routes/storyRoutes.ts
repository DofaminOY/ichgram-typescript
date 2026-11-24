import { Router } from "express";
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { postImageUpload } from "../middlewares/postUploadMiddleware.js";
import {
    createStory,
    deleteStory,
    getStory,
    listStories,
    viewStory,
} from "../controllers/storyController.js";

/** Все операции требуют действующей сессии; медиа нельзя кешировать. */
export const storyRoutes = Router();
storyRoutes.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
storyRoutes.use(authMiddleware);
storyRoutes.get("/", listStories);
storyRoutes.post("/", postImageUpload, createStory);
storyRoutes.get("/:storyId", getStory);
storyRoutes.put("/:storyId/view", viewStory);
storyRoutes.delete("/:storyId", deleteStory);
