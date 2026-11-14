import { Router } from "express";
import { login, me, register } from "../controllers/authController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const authRoutes = Router();
authRoutes.post("/register", register);
authRoutes.post("/login", login);
authRoutes.get("/me", me);
