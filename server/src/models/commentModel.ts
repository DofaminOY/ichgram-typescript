import { model, Schema } from "mongoose";

const commentModelSchema = new Schema(
    {
        author: { type: Schema.Types.ObjectId, ref: "User", required: true },
        post: { type: Schema.Types.ObjectId, ref: "Post", required: true },
        text: { type: String, required: true },
        // null у старых и новых записей; дата появляется только после изменения текста.
        editedAt: { type: Date, default: null },
    },
    { timestamps: true },
);
// Ускоряем хронологический вывод комментариев отдельной публикации.
commentModelSchema.index({ post: 1, createdAt: 1, _id: 1 });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const commentModel = model("Comment", commentModelSchema);
