import { notificationModel } from "../models/notificationModel.js";

type NotificationType = "like" | "comment" | "follow";

type NotificationInput = {
    recipientId: string;
    actorId: string;
    type: NotificationType;
    postId?: string;
    commentId?: string;
};

/** Создаёт уведомление после реального события, но не о собственном действии. */
export async function createNotification(input: NotificationInput): Promise<void> {
    if (input.recipientId.toLowerCase() === input.actorId.toLowerCase()) return;

    await notificationModel.create({
        recipient: input.recipientId,
        actor: input.actorId,
        type: input.type,
        post: input.postId ?? null,
        comment: input.commentId ?? null,
    });
}
