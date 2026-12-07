import express, { type Express } from "express";
import cors from "cors";
import { mediaRoutes } from "./routes/mediaRoutes.js";
import { authRoutes } from "./routes/authRoutes.js";
import { userRoutes } from "./routes/userRoutes.js";
import { storyRoutes } from "./routes/storyRoutes.js";
import { postRoutes } from "./routes/postRoutes.js";
import { likeRoutes } from "./routes/likeRoutes.js";
import { commentRoutes } from "./routes/commentRoutes.js";
import { searchRoutes } from "./routes/searchRoutes.js";
import { followRoutes } from "./routes/followRoutes.js";
import { notificationRoutes } from "./routes/notificationRoutes.js";
import { messageRoutes } from "./routes/messageRoutes.js";
import { notFoundMiddleware } from "./middlewares/notFoundMiddleware.js";
import { errorMiddleware } from "./middlewares/errorMiddleware.js";

/** Настраивает Express, middleware и API-маршруты без запуска HTTP-сервера. */
export function createApp(
    clientOrigin = "http://localhost:5173",
    trustProxyHops: 0 | 1 | 2 = 0,
): Express {
    const app = express();
    app.disable("x-powered-by");
    // Прямой запуск: false. EC2: два прокси, внешний очищает X-Forwarded-For.
    app.set("trust proxy", trustProxyHops === 0 ? false : trustProxyHops);
    app.use(cors({ origin: clientOrigin, credentials: true, exposedHeaders: ["Retry-After"] }));
    app.use(express.json({ limit: "1mb" }));
    // Обработчик health-check доступен без авторизации и обращения к MongoDB.
    app.get("/api/health", (_req, res) => {
        res.json({ data: { status: "ok" } });
    });
    // Основные API-маршруты и дополнительный чат подключены.
    app.use(
        "/api/auth",
        (req, res, next) => {
            res.set("Cache-Control", "no-store");
            const origin = req.get("origin");
            // Разрешаем доверенный origin; запросы CLI без Origin остаются совместимыми.
            if (origin && origin !== clientOrigin) {
                res.status(403).json({
                    error: { code: "FORBIDDEN_ORIGIN", message: "Origin not allowed" },
                });
                return;
            }
            next();
        },
        authRoutes,
    );
    app.use("/api/media", mediaRoutes);
    app.use("/api/search", searchRoutes);
    app.use("/api/notifications", notificationRoutes);
    app.use("/api/users", followRoutes);
    app.use("/api/users", userRoutes);
    app.use("/api/stories", storyRoutes);
    app.use("/api/posts", likeRoutes);
    app.use("/api/posts", commentRoutes);
    app.use("/api/posts", postRoutes);
    // История переписки и отправка сообщений доступны только по JWT.
    app.use("/api/messages", messageRoutes);
    app.use(notFoundMiddleware);
    app.use(errorMiddleware);
    return app;
}
