import { Router } from "express";
import { searchUsers } from "../controllers/searchController.js";

/** Группирует HTTP-маршруты и передаёт запросы контроллерам. */
export const searchRoutes = Router();
searchRoutes.get("/users", searchUsers);
