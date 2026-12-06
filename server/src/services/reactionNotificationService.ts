import { type Types } from "mongoose";
import { notificationModel } from "../models/notificationModel.js";
import { likeModel } from "../models/likeModel.js";
import { followModel } from "../models/followModel.js";
import { postModel } from "../models/postModel.js";

type Reaction =
    | { type: "like"; actor: string; recipient: string; post: string }
    | { type: "follow"; actor: string; recipient: string; post: null };

type ReactionScope =
    | { type: "like"; actor: string; post: string }
    | { type: "follow"; actor: string; recipient: string };

/** ID уведомления совпадает с ID конкретного лайка/подписки, а не с ID пользователя. */
async function upsertNotification(
    reaction: Reaction,
    sourceId: Types.ObjectId,
    dates: { createdAt: Date; updatedAt: Date; readAt: Date | null },
): Promise<void> {
    const filter = { _id: sourceId, ...reaction };
    try {
        await notificationModel.updateOne(
            filter,
            { $setOnInsert: { ...reaction, comment: null, ...dates } },
            { upsert: true, timestamps: false },
        );
    } catch (error) {
        // Параллельный upsert того же события может встретить уникальный индекс _id.
        if (!(
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === 11000
        )) {
            throw error;
        }
        if (!(await notificationModel.exists(filter)) && (await sourceExists(reaction, sourceId))) {
            throw error;
        }
    }
}

/** Проверяет именно исходную запись: повторный лайк получает новый ID. */
async function sourceExists(scope: ReactionScope, id: Types.ObjectId): Promise<boolean> {
    return scope.type === "like"
        ? Boolean(await likeModel.exists({ _id: id, user: scope.actor, post: scope.post }))
        : Boolean(
              await followModel.exists({
                  _id: id,
                  follower: scope.actor,
                  following: scope.recipient,
              }),
          );
}

/** Повторный PUT не меняет дату создания и состояние прочтения уведомления. */
export async function ensureReactionNotification(
    reaction: Reaction,
    sourceId: Types.ObjectId,
    createdAt: Date,
): Promise<void> {
    if (reaction.actor.toLowerCase() === reaction.recipient.toLowerCase()) return;
    await upsertNotification(reaction, sourceId, { createdAt, updatedAt: createdAt, readAt: null });
    // DELETE мог завершиться между чтением связи и записью уведомления.
    if (!(await sourceExists(reaction, sourceId))) {
        await notificationModel.deleteOne({ _id: sourceId, ...reaction });
    }
}

/** Удаляет только уведомления без действующей связи, включая повторный DELETE. */
export async function removeInactiveReactionNotifications(scope: ReactionScope): Promise<void> {
    const records = await notificationModel.find(scope).select("_id").lean();
    for (const record of records) {
        // Новая связь после повторного лайка имеет другой ID и не будет удалена.
        if (!(await sourceExists(scope, record._id))) {
            await notificationModel.deleteOne({ _id: record._id, ...scope });
        }
    }
}

/** Исправляет старые записи до запуска HTTP-сервера; повторный запуск безопасен. */
export async function reconcileReactionNotifications(): Promise<number> {
    let removed = 0;
    const cursor = notificationModel
        .find({ type: { $in: ["like", "follow"] } })
        .sort({ createdAt: -1, _id: -1 })
        .lean()
        .cursor();
    for await (const notice of cursor) {
        const actor = notice.actor.toString();
        const recipient = notice.recipient.toString();
        const post = notice.post?.toString() ?? null;
        let source: { _id: Types.ObjectId } | null = null;
        let reaction: Reaction | null = null;
        if (actor !== recipient) {
            if (
                notice.type === "like" &&
                post &&
                (await postModel.exists({ _id: post, author: recipient }))
            ) {
                source = await likeModel.findOne({ user: actor, post }).select("_id").lean();
                reaction = { type: "like", actor, recipient, post };
            } else if (notice.type === "follow" && post === null) {
                source = await followModel
                    .findOne({ follower: actor, following: recipient })
                    .select("_id")
                    .lean();
                reaction = { type: "follow", actor, recipient, post: null };
            }
        }
        if (source && reaction) {
            // Сначала сохраняем каноническую запись, только затем удаляем старую.
            // Для нескольких старых записей сохраняется самая новая (и её readAt).
            await upsertNotification(reaction, source._id, {
                createdAt: notice.createdAt,
                updatedAt: notice.updatedAt,
                readAt: notice.readAt ?? null,
            });
            if (source._id.equals(notice._id)) continue;
        }
        const result = await notificationModel.deleteOne({ _id: notice._id, type: notice.type });
        removed += result.deletedCount;
    }
    return removed;
}
