import { model, Schema } from "mongoose";

const notificationModelSchema = new Schema(
    {
        recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
        actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
        type: { type: String, enum: ["like", "comment", "follow", "reply"], required: true },
        post: { type: Schema.Types.ObjectId, ref: "Post", default: null },
        comment: { type: Schema.Types.ObjectId, ref: "Comment", default: null },
        readAt: { type: Date, default: null },
    },
    { timestamps: true },
);

// Индексы ускоряют выдачу активности и подсчёт непрочитанных записей.
notificationModelSchema.index({ recipient: 1, createdAt: -1 });
notificationModelSchema.index({ recipient: 1, readAt: 1 });
// Поиск уведомлений одной связи при отмене действия.
notificationModelSchema.index({ type: 1, actor: 1, post: 1 });
notificationModelSchema.index({ type: 1, actor: 1, recipient: 1 });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const notificationModel = model("Notification", notificationModelSchema);
