import type { RequestHandler } from "express";
// Не подключать до появления рабочей проверки JWT; доступ не разрешаем по умолчанию.
/** Обрабатывает запрос на соответствующем этапе Express. */
export const authMiddleware: RequestHandler = (_req, res) => {
    res.status(501).json({ error: { code: "AUTH_NOT_READY", message: "JWT middleware is not implemented yet" } });
};
