import { Router } from "express";
import {
    getUnreadNotificationCount,
    listNotifications,
    markNotificationRead,
    markAllNotificationsRead,
} from "../controllers/notificationController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает чтение и изменение уведомлений проверенным JWT. */
export const notificationRoutes = Router();
notificationRoutes.get("/", authMiddleware, listNotifications);
notificationRoutes.get("/unread-count", authMiddleware, getUnreadNotificationCount);
notificationRoutes.patch("/read-all", authMiddleware, markAllNotificationsRead);
notificationRoutes.patch("/:id/read", authMiddleware, markNotificationRead);
