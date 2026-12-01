import { model, Schema } from "mongoose";

const messageModelSchema = new Schema(
    {
        sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
        recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
        text: { type: String, required: true, trim: true, maxlength: 2000 },
        clientMessageId: { type: String, required: true, maxlength: 80 },
        // null — новое непрочитанное; отсутствие поля — старое сообщение.
        readAt: { type: Date },
        // Скрываем только копию участника; старые сообщения доступны обоим.
        deletedFor: { type: [Schema.Types.ObjectId], default: undefined },
    },
    { timestamps: true },
);

// Повторная доставка одного clientMessageId не создаёт второе сообщение.
messageModelSchema.index({ sender: 1, clientMessageId: 1 }, { unique: true });
// Индексы для обеих сторон переписки и сортировки по времени.
messageModelSchema.index({ sender: 1, recipient: 1, createdAt: -1, _id: -1 });
messageModelSchema.index({ recipient: 1, sender: 1, createdAt: -1, _id: -1 });

// Покрывает счётчик получателя и отметку прочтения конкретного диалога.
messageModelSchema.index({ recipient: 1, readAt: 1, sender: 1, createdAt: 1, _id: 1 });

/** Хранит личные сообщения двух пользователей. */
export const messageModel = model("Message", messageModelSchema);
