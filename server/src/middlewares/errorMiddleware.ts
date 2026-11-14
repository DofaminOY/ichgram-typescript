import type { ErrorRequestHandler } from "express";
/** Обрабатывает запрос на соответствующем этапе Express. */
export const errorMiddleware: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    // Подробности ошибки пишем только в журнал сервера, не отправляем стек клиенту.
    console.error(error);
    if (res.headersSent) return;
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
};
