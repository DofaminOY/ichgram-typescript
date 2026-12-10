import type { RequestHandler } from "express";
import { notifyNotificationsChanged } from "../sockets/notificationEvents.js";
import { followModel } from "../models/followModel.js";
import { userModel } from "../models/userModel.js";
import {
    ensureReactionNotification,
    removeInactiveReactionNotifications,
} from "../services/reactionNotificationService.js";

/** Проверяет ObjectId пользователя до передачи значения в Mongoose. */
function validUserId(value: unknown): value is string {
    return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

/** Читает только положительные целые числа; размер страницы не больше 50. */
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

type PublicUser = {
    _id: { toString(): string };
    username: string;
    fullName: string;
    profileImage?: string | null;
};

/** Возвращает только разрешённые публичные поля пользователя. */
function serializePublicUser(user: PublicUser) {
    return {
        id: user._id.toString(),
        username: user.username,
        fullName: user.fullName,
        profileImage: user.profileImage ?? null,
    };
}

/** Отвечает 400 или 404 для некорректного и отсутствующего пользователя. */
async function findTarget(
    userId: unknown,
    res: Parameters<RequestHandler>[1],
): Promise<string | null> {
    if (!validUserId(userId)) {
        res.status(400).json({ error: { code: "INVALID_USER_ID", message: "Invalid user ID" } });
        return null;
    }
    if (!(await userModel.exists({ _id: userId }))) {
        res.status(404).json({ error: { code: "USER_NOT_FOUND", message: "User not found" } });
        return null;
    }
    return userId;
}

/** Получает действующего пользователя только из проверенного JWT. */
async function findActor(res: Parameters<RequestHandler>[1]): Promise<string | null> {
    const actor: unknown = res.locals.userId;
    if (!validUserId(actor) || !(await userModel.exists({ _id: actor }))) {
        res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Authorization is required" },
        });
        return null;
    }
    return actor;
}

/** Идемпотентно подписывает текущего пользователя на другой профиль. */
export const followUser: RequestHandler = async (req, res) => {
    const actorId = await findActor(res);
    if (!actorId) return;
    const targetId = await findTarget(req.params.userId, res);
    if (!targetId) return;

    if (actorId.toLowerCase() === targetId.toLowerCase()) {
        res.status(400).json({ error: { code: "SELF_FOLLOW", message: "Cannot follow yourself" } });
        return;
    }

    try {
        // Уникальный индекс защищает от повторных и параллельных подписок.
        await followModel.updateOne(
            { follower: actorId, following: targetId },
            { $setOnInsert: { follower: actorId, following: targetId } },
            { upsert: true },
        );
    } catch (error) {
        if (!(
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === 11000
        )) {
            throw error;
        }
    }

    const follow = await followModel
        .findOne({ follower: actorId, following: targetId })
        .select("_id createdAt");
    if (follow) {
        await ensureReactionNotification(
            { type: "follow", actor: actorId, recipient: targetId, post: null },
            follow._id,
            follow.createdAt,
        );
        notifyNotificationsChanged(req, targetId);
    }

    const followersCount = await followModel.countDocuments({ following: targetId });
    res.status(200).json({ data: { userId: targetId, isFollowing: true, followersCount } });
};

/** Идемпотентно отменяет собственную подписку, не затрагивая чужие связи. */
export const unfollowUser: RequestHandler = async (req, res) => {
    const actorId = await findActor(res);
    if (!actorId) return;
    const targetId = await findTarget(req.params.userId, res);
    if (!targetId) return;

    if (actorId.toLowerCase() === targetId.toLowerCase()) {
        res.status(400).json({
            error: { code: "SELF_FOLLOW", message: "Cannot unfollow yourself" },
        });
        return;
    }

    await followModel.deleteOne({ follower: actorId, following: targetId });
    await removeInactiveReactionNotifications({
        type: "follow",
        actor: actorId,
        recipient: targetId,
    });
    notifyNotificationsChanged(req, targetId);
    const followersCount = await followModel.countDocuments({ following: targetId });
    res.status(200).json({ data: { userId: targetId, isFollowing: false, followersCount } });
};

/** Возвращает страницу подписчиков выбранного пользователя. */
export const listFollowers: RequestHandler = async (req, res) => {
    const targetId = await findTarget(req.params.userId, res);
    if (!targetId) return;
    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }

    const { page, limit } = pagination;
    const [total, records] = await Promise.all([
        followModel.countDocuments({ following: targetId }),
        followModel
            .find({ following: targetId })
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate("follower", "username fullName profileImage")
            .lean(),
    ]);

    const followers = records.flatMap((record) => {
        const user = record.follower as unknown as PublicUser | null;
        return user ? [serializePublicUser(user)] : [];
    });

    res.status(200).json({
        data: { userId: targetId, followers },
        meta: { page, limit, total, hasMore: page * limit < total },
    });
};

/** Возвращает страницу профилей, на которые подписан пользователь. */
export const listFollowing: RequestHandler = async (req, res) => {
    const targetId = await findTarget(req.params.userId, res);
    if (!targetId) return;
    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }

    const { page, limit } = pagination;
    const [total, records] = await Promise.all([
        followModel.countDocuments({ follower: targetId }),
        followModel
            .find({ follower: targetId })
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate("following", "username fullName profileImage")
            .lean(),
    ]);

    const following = records.flatMap((record) => {
        const user = record.following as unknown as PublicUser | null;
        return user ? [serializePublicUser(user)] : [];
    });

    res.status(200).json({
        data: { userId: targetId, following },
        meta: { page, limit, total, hasMore: page * limit < total },
    });
};
