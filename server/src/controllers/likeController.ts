import type { RequestHandler } from "express";
import { notifyNotificationsChanged } from "../sockets/notificationEvents.js";
import { likeModel } from "../models/likeModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import {
    ensureReactionNotification,
    removeInactiveReactionNotifications,
} from "../services/reactionNotificationService.js";

/** Проверяет ObjectId поста без неявного преобразования значения. */
function validPostId(value: unknown): value is string {
    return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

/** Читает страницу с ограничением до 50 записей. */
function readPagination(query: Record<string, unknown>): { page: number; limit: number } | null {
    const parse = (value: unknown, fallback: number): number | null => {
        if (value === undefined) return fallback;
        if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
        const numberValue = Number(value);
        return Number.isSafeInteger(numberValue) && numberValue <= 100000 ? numberValue : null;
    };
    const page = parse(query.page, 1);
    const limit = parse(query.limit, 20);
    if (page === null || limit === null || limit > 50) return null;
    return { page, limit };
}

/** Проверяет существование публикации и отдаёт согласованные ошибки API. */
async function findPost(
    postId: unknown,
    res: Parameters<RequestHandler>[1],
): Promise<string | null> {
    if (!validPostId(postId)) {
        res.status(400).json({ error: { code: "INVALID_POST_ID", message: "Invalid post ID" } });
        return null;
    }
    if (!(await postModel.exists({ _id: postId }))) {
        res.status(404).json({ error: { code: "POST_NOT_FOUND", message: "Post not found" } });
        return null;
    }
    return postId;
}

/** Идемпотентно ставит лайк от пользователя, определённого JWT. */
export const addLike: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId) return;

    const userId: unknown = res.locals.userId;
    // Проверяем не только подпись JWT, но и существование учётной записи.
    if (typeof userId !== "string" || !(await userModel.exists({ _id: userId }))) {
        res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Authorization is required" },
        });
        return;
    }

    try {
        // Уникальный индекс { user, post } исключает повторный лайк.
        await likeModel.updateOne(
            { user: userId, post: postId },
            { $setOnInsert: { user: userId, post: postId } },
            { upsert: true },
        );
    } catch (error) {
        // Параллельные одинаковые запросы могут столкнуться на уникальном индексе.
        if (!(
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === 11000
        )) {
            throw error;
        }
    }

    const [post, like] = await Promise.all([
        postModel.findById(postId).select("author"),
        likeModel.findOne({ user: userId, post: postId }).select("_id createdAt"),
    ]);
    if (post && like) {
        await ensureReactionNotification(
            { type: "like", actor: userId, recipient: post.author.toString(), post: postId },
            like._id,
            like.createdAt,
        );
        if (post.author.toString() !== userId)
            notifyNotificationsChanged(req, post.author.toString());
    }

    const likesCount = await likeModel.countDocuments({ post: postId });
    res.status(200).json({ data: { postId, isLiked: true, likesCount } });
};

/** Идемпотентно удаляет лайк текущего пользователя. */
export const removeLike: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId) return;

    const userId: unknown = res.locals.userId;
    // Проверяем не только подпись JWT, но и существование учётной записи.
    if (typeof userId !== "string" || !(await userModel.exists({ _id: userId }))) {
        res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Authorization is required" },
        });
        return;
    }

    await likeModel.deleteOne({ user: userId, post: postId });
    await removeInactiveReactionNotifications({ type: "like", actor: userId, post: postId });
    const post = await postModel.findById(postId).select("author");
    if (post && post.author.toString() !== userId)
        notifyNotificationsChanged(req, post.author.toString());
    const likesCount = await likeModel.countDocuments({ post: postId });
    res.status(200).json({ data: { postId, isLiked: false, likesCount } });
};

/** Возвращает реальное число лайков и страницу публичных пользователей. */
export const listLikes: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId) return;

    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }

    const { page, limit } = pagination;
    const [total, records] = await Promise.all([
        likeModel.countDocuments({ post: postId }),
        likeModel
            .find({ post: postId })
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate("user", "username fullName profileImage")
            .lean(),
    ]);

    type PublicUser = {
        _id: { toString(): string };
        username: string;
        fullName: string;
        profileImage?: string | null;
    };
    const users = records.flatMap((record) => {
        const user = record.user as unknown as PublicUser | null;
        if (!user) return [];
        return [
            {
                id: user._id.toString(),
                username: user.username,
                fullName: user.fullName,
                profileImage: user.profileImage ?? null,
            },
        ];
    });

    res.status(200).json({
        data: { postId, likesCount: total, users },
        meta: { page, limit, total, hasMore: page * limit < total },
    });
};
