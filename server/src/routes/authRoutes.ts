
import { Router } from "express";
import { login, me, register } from "../controllers/authController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const authRoutes = Router();

authRoutes.post("/register", register);
authRoutes.post("/login", login);
authRoutes.get("/me", authMiddleware, me);
