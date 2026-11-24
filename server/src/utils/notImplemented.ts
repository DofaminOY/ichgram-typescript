import type { RequestHandler } from "express";
/** Создаёт обработчик, который честно возвращает HTTP 501 для незавершённой функции. */
export function notImplemented(feature: string): RequestHandler {
    // Возвращаем честный ответ 501, не имитируя успешную операцию.
    return (_req, res) => {
        res.status(501).json({
            error: { code: "NOT_IMPLEMENTED", message: `${feature} is not implemented yet` },
        });
    };
}
