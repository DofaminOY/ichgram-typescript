import { Router } from "express";
import {
    createMessage,
    listConversations,
    listMessages,
} from "../controllers/messageController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает историю и отправку личных сообщений JWT. */
export const messageRoutes = Router();
messageRoutes.use(authMiddleware);
messageRoutes.get("/conversations", listConversations);
messageRoutes.get("/:userId", listMessages);
messageRoutes.post("/:userId", createMessage);
