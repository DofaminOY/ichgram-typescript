import "dotenv/config";
export interface ServerEnv {
    PORT: number;
    MONGO_URL: string;
    JWT_SECRET: string;
    CLIENT_URL: string;
    MAX_UPLOAD_BYTES: number;
    TRUST_PROXY_HOPS: 0 | 1 | 2;
}
/** Читает переменные окружения и проверяет необходимые настройки сервера. */
export function loadEnv(): ServerEnv {
    const PORT = Number(process.env.PORT ?? "5000");
    const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES ?? "5242880");
    const proxyHops = process.env.TRUST_PROXY_HOPS ?? "0";
    // Доверие включается явно, только для известной схемы reverse proxy.
    if (!/^[012]$/.test(proxyHops))
        throw new Error("Invalid TRUST_PROXY_HOPS (expected 0, 1 or 2)");
    const TRUST_PROXY_HOPS = Number(proxyHops) as 0 | 1 | 2;
    const MONGO_URL = process.env.MONGO_URL?.trim() ?? "";
    const JWT_SECRET = process.env.JWT_SECRET?.trim() ?? "";
    if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error("Invalid PORT");
    if (!Number.isInteger(MAX_UPLOAD_BYTES) || MAX_UPLOAD_BYTES < 1)
        throw new Error("Invalid MAX_UPLOAD_BYTES");
    if (!MONGO_URL) throw new Error("Set MONGO_URL in server/.env");
    if (!JWT_SECRET || JWT_SECRET.startsWith("replace-"))
        throw new Error("Set a secure JWT_SECRET in server/.env");
    return {
        PORT,
        MAX_UPLOAD_BYTES,
        TRUST_PROXY_HOPS,
        MONGO_URL,
        JWT_SECRET,
        CLIENT_URL: process.env.CLIENT_URL ?? "http://localhost:5173",
    };
}
