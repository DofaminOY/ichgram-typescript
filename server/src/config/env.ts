import "dotenv/config";
export interface ServerEnv {
    PORT: number;
    MONGO_URL: string;
    JWT_SECRET: string;
    CLIENT_URL: string;
    MAX_UPLOAD_BYTES: number;
}
/** Читает переменные окружения и проверяет необходимые настройки сервера. */
export function loadEnv(): ServerEnv {
    const PORT = Number(process.env.PORT ?? "5000");
    const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES ?? "5242880");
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
        MONGO_URL,
        JWT_SECRET,
        CLIENT_URL: process.env.CLIENT_URL ?? "http://localhost:5173",
    };
}
