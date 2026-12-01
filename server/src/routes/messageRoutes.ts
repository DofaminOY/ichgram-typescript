import { Router } from "express";
import {
    createMessage,
    deleteConversation,
    listConversations,
    listMessages,
    getUnreadMessageCount,
    markMessagesRead,
} from "../controllers/messageController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает историю и отправку личных сообщений JWT. */
export const messageRoutes = Router();
messageRoutes.use(authMiddleware);
messageRoutes.get("/conversations", listConversations);
messageRoutes.get("/unread-count", getUnreadMessageCount);
messageRoutes.put("/:userId/read", markMessagesRead);
messageRoutes.get("/:userId", listMessages);
messageRoutes.post("/:userId", createMessage);
messageRoutes.delete("/:userId", deleteConversation);
