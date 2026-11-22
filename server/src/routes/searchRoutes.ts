import { Router } from "express";
import { searchUsers } from "../controllers/searchController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

/** Поиск пользователей доступен только авторизованным участникам. */
export const searchRoutes = Router();
searchRoutes.get("/users", authMiddleware, searchUsers);
