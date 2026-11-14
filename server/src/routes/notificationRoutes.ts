import { Router } from "express";
import { listNotifications, markNotificationRead } from "../controllers/notificationController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const notificationRoutes = Router();
notificationRoutes.get("/", listNotifications);
notificationRoutes.patch("/:id/read", markNotificationRead);
