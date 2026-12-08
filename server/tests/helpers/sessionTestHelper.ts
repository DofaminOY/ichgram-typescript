import { createSession } from "../../src/services/sessionService.js";

/** Создаёт действительный токен для интеграционного теста в его временной БД. */
export async function testAccessToken(userId: string): Promise<string> {
    return (await createSession(userId)).token;
}
