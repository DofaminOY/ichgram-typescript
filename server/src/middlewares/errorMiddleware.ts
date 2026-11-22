import type { ErrorRequestHandler } from "express";

/** Определяет ошибки разбора HTTP-запроса без доверия произвольному error.status. */
function getRequestErrorType(error: unknown): string | null {
    if (typeof error !== "object" || error === null || !("type" in error)) {
        return null;
    }

    return typeof error.type === "string" ? error.type : null;
}

/** Возвращает корректные 4xx для плохого JSON и общий 500 для внутренних ошибок. */
export const errorMiddleware: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    // После отправки заголовков обработку ошибки должен завершить Express.
    if (res.headersSent) {
        next(error);
        return;
    }

    const type = getRequestErrorType(error);
    if (type === "entity.parse.failed") {
        res.status(400).json({
            error: { code: "INVALID_JSON", message: "Malformed JSON request body" },
        });
        return;
    }

    if (type === "entity.too.large") {
        res.status(413).json({
            error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" },
        });
        return;
    }

    if (type === "encoding.unsupported" || type === "charset.unsupported") {
        res.status(415).json({
            error: { code: "UNSUPPORTED_ENCODING", message: "Unsupported request encoding" },
        });
        return;
    }

    // Подробности внутренних ошибок не раскрываем клиенту.
    console.error(error);
    res.status(500).json({
        error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
};
