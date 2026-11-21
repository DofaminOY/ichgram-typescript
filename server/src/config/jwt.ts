import jwt, { type SignOptions } from "jsonwebtoken";
import { loadEnv } from "./env.js";

/** Подписывает JWT для уже созданного пользователя. */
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
