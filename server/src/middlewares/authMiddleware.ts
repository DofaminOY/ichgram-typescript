import type { RequestHandler } from "express";
import { validateSessionToken } from "../services/sessionService.js";

/** Проверяет Bearer JWT и передаёт идентификатор пользователя следующему обработчику. */
export const authMiddleware: RequestHandler = async (req, res, next) => {
    const authorization = req.get("authorization");
    const match = authorization?.match(/^Bearer ([^\s]+)$/i);

    if (!match) {
        res.status(401).json({
            error: {
                code: "UNAUTHORIZED",
                message: "Authorization token is required",
            },
        });
        return;
    }

    const claims = await validateSessionToken(match[1]!);

    if (!claims) {
        res.status(401).json({
            error: {
                code: "INVALID_TOKEN",
                message: "Invalid or expired token",
            },
        });
        return;
    }

    // res.locals относится только к текущему HTTP-запросу.
    res.locals.userId = claims.userId;
    next();
};

/** Разрешает публичный просмотр, но проверяет JWT, если он передан. */
export const optionalAuthMiddleware: RequestHandler = (req, res, next) => {
    if (req.get("authorization") === undefined) {
        next();
        return;
    }

    return authMiddleware(req, res, next);
};
