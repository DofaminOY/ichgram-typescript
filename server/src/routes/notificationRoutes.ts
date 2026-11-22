import { Router } from "express";
import { listNotifications, markNotificationRead } from "../controllers/notificationController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Защищает чтение и изменение уведомлений проверенным JWT. */
export const notificationRoutes = Router();
notificationRoutes.get("/", authMiddleware, listNotifications);
notificationRoutes.patch("/:id/read", authMiddleware, markNotificationRead);
