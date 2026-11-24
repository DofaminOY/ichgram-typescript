import jwt from "jsonwebtoken";
import { loadEnv } from "./env.js";

export const ACCESS_TOKEN_SECONDS = 15 * 60;
const objectId = /^[a-f\d]{24}$/i;

/** Подписывает короткоживущий JWT, привязанный к серверной сессии. */
export function signAccessToken(userId: string, sessionId: string): string {
    return jwt.sign({ sub: userId, sid: sessionId }, loadEnv().JWT_SECRET, {
        algorithm: "HS256",
        expiresIn: ACCESS_TOKEN_SECONDS,
    });
}

/** Проверяет подпись, срок действия и идентификаторы пользователя и сессии. */
export function readAccessClaims(
    token: string,
): { userId: string; sessionId: string; expiresAt: number } | null {
    const { JWT_SECRET } = loadEnv();
    try {
        const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
        if (
            typeof payload === "string" ||
            typeof payload.sub !== "string" ||
            !objectId.test(payload.sub) ||
            typeof payload.sid !== "string" ||
            !objectId.test(payload.sid) ||
            typeof payload.exp !== "number"
        )
            return null;
        return { userId: payload.sub, sessionId: payload.sid, expiresAt: payload.exp * 1000 };
    } catch (error) {
        if (error instanceof jwt.JsonWebTokenError) return null;
        throw error;
    }
}

/** Возвращает субъект действительного JWT без проверки состояния сессии в БД. */
export function verifyAccessToken(token: string): string | null {
    return readAccessClaims(token)?.userId ?? null;
}
