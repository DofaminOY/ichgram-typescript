import { Router, type RequestHandler } from "express";
import { login, me, register, refresh, logout } from "../controllers/authController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const authRoutes = Router();

authRoutes.post("/register", register);
authRoutes.post("/login", login);
authRoutes.get("/me", authMiddleware, me);

// Нестандартный заголовок требует CORS preflight и защищает cookie-запросы от CSRF.
const requireSessionHeader: RequestHandler = (req, res, next) => {
    if (req.get("X-Session-Request") !== "1") {
        res.status(403).json({
            error: { code: "CSRF_REJECTED", message: "Session header required" },
        });
        return;
    }
    next();
};
authRoutes.post("/refresh", requireSessionHeader, refresh);
authRoutes.post("/logout", requireSessionHeader, logout);
