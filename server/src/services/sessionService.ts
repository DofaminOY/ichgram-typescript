import { createHash, randomBytes } from "node:crypto";
import type { Request, Response, CookieOptions } from "express";
import { Types } from "mongoose";
import type { Server } from "socket.io";
import { readAccessClaims, signAccessToken } from "../config/jwt.js";
import { sessionModel } from "../models/sessionModel.js";
import { userModel } from "../models/userModel.js";
import { serializeUser } from "../utils/serializeUser.js";

export const IDLE_MS = 60 * 60 * 1000;
export const ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE = "ichgram_refresh";

/** Настройки cookie одинаковы при установке и удалении. */
function cookieOptions(): CookieOptions {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/api/auth",
    };
}

/** Хеширует случайный токен для поиска сессии без хранения секрета. */
function hash(value: string) {
    return createHash("sha256").update(value).digest("hex");
}

/** Читает только cookie нашего приложения; недопустимые значения отвергаются. */
function readRefresh(req: Request): string | null {
    const values = (req.headers.cookie ?? "")
        .split(";")
        .map((part) => part.trim())
        .filter((part) => part.startsWith(`${COOKIE}=`))
        .map((part) => part.slice(COOKIE.length + 1));
    return values.length === 1 && /^[a-f0-9]{64}$/.test(values[0]!) ? values[0]! : null;
}

/** Использует оба ограничения времени в каждом запросе к сессии. */
function activeFilter(now: Date) {
    return { expiresAt: { $gt: now }, lastActivityAt: { $gt: new Date(now.getTime() - IDLE_MS) } };
}

/** Возвращает действительную сессию по JWT, не продлевая её фоновыми запросами. */
export async function validateSessionToken(token: string) {
    const claims = readAccessClaims(token);
    if (!claims) return null;
    const session = await sessionModel
        .findOne({
            _id: claims.sessionId,
            user: claims.userId,
            ...activeFilter(new Date()),
        })
        .select("credentialVersion");
    if (!session) return null;
    const user = await userModel.findById(claims.userId).select("credentialVersion");
    // Старые сессии версии 0 продолжают работать до первой смены пароля.
    if (!user || (session.credentialVersion ?? 0) !== (user.credentialVersion ?? 0)) return null;
    return claims;
}

/** Создаёт новую сессию с независимым случайным refresh-токеном. */
export async function createSession(userId: string, credentialVersion?: number) {
    // Логин передаёт версию именно тех credentials, которые были проверены bcrypt.
    const version =
        credentialVersion ??
        (await userModel.findById(userId).select("credentialVersion").orFail()).credentialVersion ??
        0;
    const now = new Date();
    const refresh = randomBytes(32).toString("hex");
    const sessionId = new Types.ObjectId();
    const token = signAccessToken(userId, sessionId.toString());
    const expiresAt = new Date(now.getTime() + ABSOLUTE_MS);
    await sessionModel.create({
        _id: sessionId,
        user: userId,
        refreshHash: hash(refresh),
        credentialVersion: version,
        lastActivityAt: now,
        expiresAt,
    });
    return { token, refresh, expiresAt };
}

/** Отзывает предыдущую сессию этого браузера, затем записывает новую cookie. */
export async function startBrowserSession(
    req: Request,
    res: Response,
    userId: string,
    credentialVersion = 0,
) {
    await revokeBrowserSession(req);
    const session = await createSession(userId, credentialVersion);
    res.cookie(COOKIE, session.refresh, { ...cookieOptions(), expires: session.expiresAt });
    return session.token;
}

/** Удаляет сессию даже при истёкшем access-токене. */
export async function revokeBrowserSession(req: Request) {
    const refresh = readRefresh(req);
    if (!refresh) return;
    const removed = await sessionModel.findOneAndDelete({ refreshHash: hash(refresh) });
    if (removed) {
        const io = req.app.get("socketIo") as Server | undefined;
        io?.in(`session:${removed._id.toString()}`).disconnectSockets(true);
    }
}

/** Удаляет cookie с теми же атрибутами и путём. */
export function clearSessionCookie(res: Response) {
    res.clearCookie(COOKIE, cookieOptions());
}

/** Восстанавливает вход или фиксирует явную активность; фоновый refresh не продлевает сессию. */
export async function refreshBrowserSession(req: Request) {
    const refresh = readRefresh(req);
    if (!refresh) return null;
    const now = new Date();
    const filter = { refreshHash: hash(refresh), ...activeFilter(now) };
    // Условное атомарное обновление не позволяет оживить просроченную сессию.
    const expectedId: unknown = req.body?.sessionId;
    const wantsActivity =
        req.body?.active === true &&
        typeof expectedId === "string" &&
        /^[a-f\d]{24}$/i.test(expectedId);
    // Событие старой вкладки не продлевает новую сессию другого аккаунта.
    const updated = wantsActivity
        ? await sessionModel.findOneAndUpdate(
              { ...filter, _id: expectedId },
              { $max: { lastActivityAt: now } },
              { returnDocument: "after" },
          )
        : null;
    const session = updated ?? (await sessionModel.findOne(filter));
    if (!session) return null;
    const user = await userModel.findById(session.user).select("+credentialVersion");
    if (!user || (session.credentialVersion ?? 0) !== (user.credentialVersion ?? 0)) {
        await sessionModel.deleteOne({ _id: session._id });
        return null;
    }
    const userId = user._id.toString();
    const sessionId = session._id.toString();
    const supplied = req.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
    const claims = supplied ? readAccessClaims(supplied) : null;
    // Не меняем JWT при каждом опросе, чтобы не перезагружать ленту и чат.
    const token =
        supplied &&
        claims?.sessionId === sessionId &&
        claims.userId === userId &&
        claims.expiresAt > now.getTime() + 3 * 60 * 1000
            ? supplied
            : signAccessToken(userId, sessionId);
    return {
        user: serializeUser(user),
        token,
        sessionId,
        idleExpiresAt: Math.min(
            session.lastActivityAt.getTime() + IDLE_MS,
            session.expiresAt.getTime(),
        ),
        expiresAt: session.expiresAt.getTime(),
        serverNow: Date.now(),
    };
}
