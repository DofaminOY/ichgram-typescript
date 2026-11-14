import type { RequestHandler } from "express";
/** Обрабатывает запрос на соответствующем этапе Express. */
export const notFoundMiddleware: RequestHandler = (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "API route not found" } });
};
