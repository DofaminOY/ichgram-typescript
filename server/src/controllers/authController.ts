import bcrypt from "bcrypt";
import type { RequestHandler, Response } from "express";
import { loadEnv } from "../config/env.js";
import {
    startBrowserSession,
    refreshBrowserSession,
    revokeBrowserSession,
    clearSessionCookie,
} from "../services/sessionService.js";
import { userModel } from "../models/userModel.js";
import { serializeUser } from "../utils/serializeUser.js";
import { validateLoginData, validateRegistrationData } from "../validators/authValidators.js";

type DuplicateField = "email" | "username";

/** Отправляет одинаковый HTTP 409 при дубликате email или username. */
function sendDuplicateResponse(res: Response, field?: DuplicateField): void {
    res.status(409).json({
        error: {
            code: "USER_ALREADY_EXISTS",
            message: "Email or username is already in use",
            ...(field ? { fields: { [field]: "Already in use" } } : {}),
        },
    });
}

/** Определяет дубликат по уникальному индексу MongoDB, включая конкурентные запросы. */
function getDuplicateField(error: unknown): DuplicateField | undefined | null {
    if (typeof error !== "object" || error === null || !("code" in error) || error.code !== 11000) {
        return null;
    }

    const keyPattern = "keyPattern" in error ? error.keyPattern : null;

    if (typeof keyPattern === "object" && keyPattern !== null) {
        if ("email" in keyPattern) return "email";
        if ("username" in keyPattern) return "username";
    }

    return undefined;
}

/** Валидирует регистрацию, хеширует пароль, сохраняет пользователя и выдаёт JWT. */
export const register: RequestHandler = async (req, res) => {
    const validation = validateRegistrationData(req.body);

    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid registration data",
                fields: validation.fields,
            },
        });
        return;
    }

    const { email, username, fullName, password } = validation.data;

    const existingUser = await userModel
        .findOne({ $or: [{ email }, { username }] })
        .select("+email");

    if (existingUser) {
        sendDuplicateResponse(res, existingUser.email === email ? "email" : "username");
        return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Проверяем конфигурацию JWT до записи пользователя в базу.
    const user = new userModel({ email, username, fullName, passwordHash });
    loadEnv();

    try {
        await user.save();
        const token = await startBrowserSession(req, res, user._id.toString());
        res.status(201).json({ data: { user: serializeUser(user), token } });
    } catch (error) {
        const duplicateField = getDuplicateField(error);

        if (duplicateField !== null) {
            sendDuplicateResponse(res, duplicateField);
            return;
        }

        throw error;
    }
};

/** Проверяет логин и пароль, возвращает JWT без раскрытия причины отказа. */
export const login: RequestHandler = async (req, res) => {
    const validation = validateLoginData(req.body);

    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid login data",
                fields: validation.fields,
            },
        });
        return;
    }

    const { identifier, password } = validation.data;

    const user = await userModel
        .findOne({ $or: [{ email: identifier }, { username: identifier }] })
        .select("+passwordHash +credentialVersion");

    // Одинаковый ответ для неизвестного пользователя и неверного пароля.
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
        res.status(401).json({
            error: {
                code: "INVALID_CREDENTIALS",
                message: "Invalid email, username or password",
            },
        });
        return;
    }

    const token = await startBrowserSession(
        req,
        res,
        user._id.toString(),
        user.credentialVersion ?? 0,
    );

    res.status(200).json({
        data: {
            user: serializeUser(user),
            token,
        },
    });
};

/** Возвращает текущего пользователя по идентификатору из проверенного JWT. */
export const me: RequestHandler = async (_req, res) => {
    const userId: unknown = res.locals.userId;

    if (typeof userId !== "string") {
        res.status(401).json({
            error: {
                code: "UNAUTHORIZED",
                message: "Authorization is required",
            },
        });
        return;
    }

    const user = await userModel.findById(userId);

    if (!user) {
        res.status(401).json({
            error: {
                code: "INVALID_TOKEN",
                message: "Invalid or expired token",
            },
        });
        return;
    }

    res.status(200).json({
        data: {
            user: serializeUser(user),
        },
    });
};

/** Восстанавливает сессию по HttpOnly cookie без повторного ввода пароля. */
export const refresh: RequestHandler = async (req, res) => {
    const session = await refreshBrowserSession(req);
    if (!session) {
        // Не отправляем Set-Cookie на ошибке refresh: ответ из другой вкладки может быть устаревшим.
        res.status(401).json({ error: { code: "SESSION_EXPIRED", message: "Session expired" } });
        return;
    }
    res.json({ data: session });
};

/** Отзывает сессию на сервере и удаляет cookie браузера. */
export const logout: RequestHandler = async (req, res) => {
    await revokeBrowserSession(req);
    clearSessionCookie(res);
    res.json({ data: { success: true } });
};
