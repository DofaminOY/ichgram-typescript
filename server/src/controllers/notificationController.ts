import type { RequestHandler } from "express";
import { notifyNotificationsChanged } from "../sockets/notificationEvents.js";
import { notificationModel } from "../models/notificationModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";

type PublicActor = {
    _id: { toString(): string };
    username: string;
    fullName: string;
    profileImage?: string | null;
};

type PopulatedNotification = {
    _id: { toString(): string };
    actor: PublicActor | null;
    type: "like" | "comment" | "follow" | "reply";
    post?: { toString(): string } | null;
    comment?: { toString(): string } | null;
    readAt?: Date | null;
    createdAt: Date;
};

/** Отдаёт только публичную информацию об авторе события. */
function serializeNotification(notification: PopulatedNotification) {
    return {
        id: notification._id.toString(),
        type: notification.type,
        actor: notification.actor
            ? {
                  id: notification.actor._id.toString(),
                  username: notification.actor.username,
                  fullName: notification.actor.fullName,
                  profileImage: notification.actor.profileImage ?? null,
              }
            : null,
        postId: notification.post?.toString() ?? null,
        commentId: notification.comment?.toString() ?? null,
        isRead: notification.readAt != null,
        readAt: notification.readAt ?? null,
        createdAt: notification.createdAt,
    };
}

/** Принимает страницу и лимит в пределах согласованного API. */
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

/** Проверяет существование пользователя, подтверждённого JWT. */
async function currentUserId(res: Parameters<RequestHandler>[1]): Promise<string | null> {
    const userId: unknown = res.locals.userId;
    if (
        typeof userId !== "string" ||
        !/^[a-f\d]{24}$/i.test(userId) ||
        !(await userModel.exists({ _id: userId }))
    ) {
        res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Authorization is required" },
        });
        return null;
    }
    return userId;
}

/** Возвращает только число своих непрочитанных, не загружая изображения. */
export const getUnreadNotificationCount: RequestHandler = async (_req, res) => {
    const userId = await currentUserId(res);
    if (!userId) return;
    const count = await notificationModel.countDocuments({ recipient: userId, readAt: null });
    res.set("Cache-Control", "no-store").status(200).json({ data: { count } });
};

/** Отмечает все свои непрочитанные события до границы открытия панели.
 * Новые события после этой границы и время первого чтения не меняются.
 */
export const markAllNotificationsRead: RequestHandler = async (req, res) => {
    const userId = await currentUserId(res);
    if (!userId) return;
    const before: unknown = req.body?.before;
    const readAt = new Date();
    const cutoff = typeof before === "string" ? new Date(before) : null;
    if (
        !cutoff ||
        !Number.isFinite(cutoff.getTime()) ||
        cutoff.toISOString() !== before ||
        cutoff.getTime() > readAt.getTime()
    ) {
        res.status(400).json({
            error: { code: "INVALID_READ_BOUNDARY", message: "Invalid notification read boundary" },
        });
        return;
    }
    const result = await notificationModel.updateMany(
        { recipient: userId, readAt: null, createdAt: { $lte: cutoff } },
        { $set: { readAt } },
    );
    if (result.modifiedCount > 0) notifyNotificationsChanged(req, userId);
    res.status(200).json({ data: { count: result.modifiedCount, readAt } });
};

/** Возвращает страницу только своих уведомлений и число непрочитанных. */
export const listNotifications: RequestHandler = async (req, res) => {
    const userId = await currentUserId(res);
    if (!userId) return;
    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }

    const { page, limit } = pagination;
    // Изображения хранятся в Base64, поэтому ограничиваем расширенную выдачу восемью событиями.
    const includePreviews = req.query.includePreviews === "true";
    if (includePreviews && limit > 8) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Preview limit must not exceed 8" },
        });
        return;
    }
    // Серверная граница фиксируется до чтения страницы, без часов браузера.
    const readThrough = new Date().toISOString();
    const filter = { recipient: userId };
    const [total, unreadCount, records] = await Promise.all([
        notificationModel.countDocuments(filter),
        notificationModel.countDocuments({ ...filter, readAt: null }),
        notificationModel
            .find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate("actor", "username fullName profileImage")
            .lean(),
    ]);

    const notifications = (records as unknown as PopulatedNotification[]).map(
        serializeNotification,
    );
    const postIds = [
        ...new Set(notifications.flatMap((item) => (item.postId ? [item.postId] : []))),
    ];
    // Один запрос для всех превью страницы; не выдаём чужие изображения по произвольному ID.
    const previews =
        includePreviews && postIds.length > 0
            ? await postModel
                  .find({ _id: { $in: postIds }, author: userId })
                  .select("image")
                  .lean()
            : [];
    const images = new Map(previews.map((post) => [post._id.toString(), post.image]));
    res.status(200).json({
        data: {
            notifications: includePreviews
                ? notifications.map((item) => ({
                      ...item,
                      postImage: item.postId ? (images.get(item.postId) ?? null) : null,
                  }))
                : notifications,
            unreadCount,
            readThrough,
        },
        meta: { page, limit, total, hasMore: page * limit < total },
    });
};

/** Помечает прочитанным только своё уведомление, сохраняя дату первого чтения. */
export const markNotificationRead: RequestHandler = async (req, res) => {
    const userId = await currentUserId(res);
    if (!userId) return;
    const id = req.params.id;
    if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id)) {
        res.status(400).json({
            error: { code: "INVALID_NOTIFICATION_ID", message: "Invalid notification ID" },
        });
        return;
    }

    // Фильтр recipient не позволяет изменить чужое уведомление.
    const notification = await notificationModel.findOne({ _id: id, recipient: userId });
    if (!notification) {
        res.status(404).json({
            error: { code: "NOTIFICATION_NOT_FOUND", message: "Notification not found" },
        });
        return;
    }

    if (!notification.readAt) {
        notification.readAt = new Date();
        await notification.save();
        notifyNotificationsChanged(req, userId);
    }
    await notification.populate("actor", "username fullName profileImage");

    res.status(200).json({
        data: {
            notification: serializeNotification(notification as unknown as PopulatedNotification),
        },
    });
};
