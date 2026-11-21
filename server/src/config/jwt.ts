import jwt, { type SignOptions } from "jsonwebtoken";
import { loadEnv } from "./env.js";

/** Подписывает JWT для созданного или авторизованного пользователя. */
export function signAccessToken(userId: string): string {
    const env = loadEnv();
    const expiresIn = env.JWT_EXPIRES_IN;

    if (!/^[1-9]\d*(s|m|h|d|w|y)$/.test(expiresIn)) {
        throw new Error("Invalid JWT_EXPIRES_IN");
    }

    return jwt.sign({ sub: userId }, env.JWT_SECRET, {
        expiresIn: expiresIn as SignOptions["expiresIn"],
    });
}

/** Проверяет подпись, срок действия и идентификатор пользователя в JWT. */
export function verifyAccessToken(token: string): string | null {
    const env = loadEnv();

    try {
        const payload = jwt.verify(token, env.JWT_SECRET, {
            algorithms: ["HS256"],
        });

        if (typeof payload === "string" || typeof payload.sub !== "string") {
            return null;
        }

        return /^[a-f\d]{24}$/i.test(payload.sub) ? payload.sub : null;
    } catch (error) {
        // Неверный, ещё не действующий или просроченный токен даёт HTTP 401.
        if (error instanceof jwt.JsonWebTokenError) {
            return null;
        }

        // Ошибки настройки сервера не маскируем под неправильный токен.
        throw error;
    }
}
