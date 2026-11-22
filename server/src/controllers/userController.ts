import type { RequestHandler } from "express";
import { followModel } from "../models/followModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { notImplemented } from "../utils/notImplemented.js";
import { serializeUser } from "../utils/serializeUser.js";
import { validateProfileUpdate } from "../validators/userValidators.js";

/** Возвращает публичный профиль и реальные счётчики постов и подписок. */
export const getUser: RequestHandler = async (req, res) => {
    const userId = req.params.userId;

    if (typeof userId !== "string" || !/^[a-f\d]{24}$/i.test(userId)) {
        res.status(400).json({
            error: {
                code: "INVALID_USER_ID",
                message: "Invalid user ID",
            },
        });
        return;
    }

    const user = await userModel.findById(userId);

    if (!user) {
        res.status(404).json({
            error: {
                code: "USER_NOT_FOUND",
                message: "User not found",
            },
        });
        return;
    }

    // Получаем реальные счётчики из соответствующих коллекций MongoDB.
    const [posts, followers, following] = await Promise.all([
        postModel.countDocuments({ author: user._id }),
        followModel.countDocuments({ following: user._id }),
        followModel.countDocuments({ follower: user._id }),
    ]);

    res.status(200).json({
        data: {
            user: serializeUser(user),
            counts: { posts, followers, following },
        },
    });
};

/** Изменяет только собственный профиль пользователя из проверенного JWT. */
export const updateMe: RequestHandler = async (req, res) => {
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

    const validation = validateProfileUpdate(req.body);

    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid profile data",
                fields: validation.fields,
            },
        });
        return;
    }

    try {
        // Обновляем исключительно разрешённые поля текущего пользователя.
        const user = await userModel.findByIdAndUpdate(
            userId,
            { $set: validation.data },
            {
                returnDocument: "after",
                runValidators: true,
            },
        );

        if (!user) {
            res.status(404).json({
                error: {
                    code: "USER_NOT_FOUND",
                    message: "User not found",
                },
            });
            return;
        }

        res.status(200).json({
            data: {
                user: serializeUser(user),
            },
        });
    } catch (error) {
        // Уникальный индекс MongoDB защищает от повторного username.
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === 11000
        ) {
            res.status(409).json({
                error: {
                    code: "USER_ALREADY_EXISTS",
                    message: "Username is already in use",
                    fields: {
                        username: "Already in use",
                    },
                },
            });
            return;
        }

        throw error;
    }
};

/** Список публикаций пользователя реализуем вместе с Posts API. */
export const listUserPosts = notImplemented("listUserPosts");
