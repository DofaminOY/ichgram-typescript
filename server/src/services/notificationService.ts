import { notificationModel } from "../models/notificationModel.js";
import { commentModel } from "../models/commentModel.js";

type NotificationInput = {
    recipientId: string;
    actorId: string;
    type: "comment" | "reply";
    postId: string;
    commentId: string;
};

/** Комментарии — отдельные события; лайки и подписки обрабатывает reactionNotificationService. */
export async function createNotification(input: NotificationInput): Promise<void> {
    if (input.recipientId.toLowerCase() === input.actorId.toLowerCase()) return;

    const notice = await notificationModel.create({
        recipient: input.recipientId,
        actor: input.actorId,
        type: input.type,
        post: input.postId,
        comment: input.commentId,
    });
    // Если комментарий удалён параллельно с созданием уведомления, не оставляем сироту.
    if (
        !(await commentModel.exists({
            _id: input.commentId,
            post: input.postId,
            author: input.actorId,
        }))
    ) {
        await notificationModel.deleteOne({ _id: notice._id });
    }
}
