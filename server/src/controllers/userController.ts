import type { RequestHandler } from "express";
import { followModel } from "../models/followModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { notImplemented } from "../utils/notImplemented.js";
import { serializeUser } from "../utils/serializeUser.js";

/** Возвращает публичный профиль и реальные счётчики постов и подписок. */
export const getUser: RequestHandler = async (req, res) => {
    const userId = req.params.userId;

    if (typeof userId !== "string" || !/^[a-f\d]{24}$/i.test(userId)) {
        res.status(400).json({
            error: { code: "INVALID_USER_ID", message: "Invalid user ID" },
        });
        return;
    }

    const user = await userModel.findById(userId);

    if (!user) {
        res.status(404).json({
            error: { code: "USER_NOT_FOUND", message: "User not found" },
        });
        return;
    }

    // Получаем счётчики из отдельных коллекций, не дублируя их в User.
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

/** Изменение своего профиля добавим отдельным коммитом. */
export const updateMe = notImplemented("updateMe");

/** Список публикаций пользователя добавим вместе с Posts API. */
export const listUserPosts = notImplemented("listUserPosts");
