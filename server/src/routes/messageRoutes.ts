import { Router } from "express";
import { listConversations, listMessages } from "../controllers/messageController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const messageRoutes = Router();
messageRoutes.get("/conversations", listConversations);
messageRoutes.get("/:userId", listMessages);
