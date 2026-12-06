import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import type { RequestHandler } from "express";
import type { Server } from "socket.io";
import { userModel } from "../models/userModel.js";
import { sessionModel } from "../models/sessionModel.js";
import {
    configuredPasswordResetMailer,
    createPasswordResetLink,
    type PasswordResetMailer,
} from "../services/passwordResetMailService.js";
import {
    validateForgotPassword,
    validateResetPassword,
} from "../validators/passwordResetValidators.js";

const RESET_MS = 15 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** Создаёт не более одного действующего токена на пользователя. */
export const forgotPassword: RequestHandler = async (req, res) => {
    const input = validateForgotPassword(req.body);
    if (!input) {
        res.status(400).json({
            error: { code: "VALIDATION_ERROR", message: "Enter a valid email or username" },
        });
        return;
    }
    // Тесты могут передать внутренний транспорт; HTTP-клиент не управляет этой настройкой.
    const mailer =
        (req.app.get("passwordResetMailer") as PasswordResetMailer | undefined) ??
        configuredPasswordResetMailer();
    if (!mailer) {
        res.status(503).json({
            error: {
                code: "RESET_UNAVAILABLE",
                message: "Password recovery is temporarily unavailable",
            },
        });
        return;
    }
    const now = new Date();
    const token = randomBytes(32).toString("hex");
    const tokenHash = hash(token);
    const link = createPasswordResetLink(token);
    const user = await userModel
        .findOneAndUpdate(
            {
                $and: [
                    { $or: [{ email: input.identifier }, { username: input.identifier }] },
                    {
                        $or: [
                            { passwordResetRequestedAt: { $exists: false } },
                            {
                                passwordResetRequestedAt: {
                                    $lte: new Date(now.getTime() - COOLDOWN_MS),
                                },
                            },
                        ],
                    },
                ],
            },
            {
                $set: {
                    passwordResetHash: tokenHash,
                    passwordResetExpiresAt: new Date(now.getTime() + RESET_MS),
                    passwordResetRequestedAt: now,
                },
            },
            { returnDocument: "after" },
        )
        .select("+email");
    // Одинаковый ответ для известного, неизвестного аккаунта и cooldown; SMTP не задерживает HTTP-ответ.
    res.status(202).json({
        data: {
            message: "If an account matches your details, you will receive a password reset link.",
        },
    });
    if (!user) return;
    try {
        await mailer(user.email, link);
    } catch {
        // Никогда не выводим токен, адрес получателя, URL или SMTP credentials.
        console.error("Password reset email delivery failed");
        try {
            await userModel.updateOne(
                { _id: user._id, passwordResetHash: tokenHash },
                { $unset: { passwordResetHash: 1, passwordResetExpiresAt: 1 } },
            );
        } catch {
            console.error("Password reset cleanup failed");
        }
    }
};

/** Атомарно меняет пароль и потребляет токен в том же документе MongoDB. */
export const resetPassword: RequestHandler = async (req, res) => {
    const validation = validateResetPassword(req.body);
    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid reset data",
                fields: validation.fields,
            },
        });
        return;
    }
    const { token, password } = validation.data;
    const tokenHash = hash(token);
    const filter = () => ({
        passwordResetHash: tokenHash,
        passwordResetExpiresAt: { $gt: new Date() },
    });
    const candidate = await userModel.exists(filter());
    if (candidate) {
        const passwordHash = await bcrypt.hash(password, 12);
        const changed = await userModel
            .findOneAndUpdate(
                { _id: candidate._id, ...filter() },
                {
                    $set: { passwordHash },
                    $inc: { credentialVersion: 1 },
                    $unset: { passwordResetHash: 1, passwordResetExpiresAt: 1 },
                },
                { returnDocument: "after" },
            )
            .select("+credentialVersion");
        if (changed) {
            // Смена версии уже блокирует старые JWT и refresh cookie даже при сбое очистки.
            const stale = {
                user: changed._id,
                $or: [
                    { credentialVersion: { $exists: false } },
                    { credentialVersion: { $lt: changed.credentialVersion } },
                ],
            };
            try {
                const sessions = await sessionModel.find(stale).select("_id");
                await sessionModel.deleteMany(stale);
                const io = req.app.get("socketIo") as Server | undefined;
                for (const session of sessions)
                    io?.in(`session:${session._id.toString()}`).disconnectSockets(true);
            } catch {
                console.error("Old session cleanup failed");
            }
            res.json({ data: { success: true } });
            return;
        }
    }
    res.status(400).json({
        error: { code: "INVALID_RESET_TOKEN", message: "Invalid or expired reset link" },
    });
};
