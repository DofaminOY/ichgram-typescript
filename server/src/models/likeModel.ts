import { model, Schema } from "mongoose";

const likeModelSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },
        post: { type: Schema.Types.ObjectId, ref: "Post", required: true },
    },
    { timestamps: true },
);
likeModelSchema.index({ user: 1, post: 1 }, { unique: true });
// Список лайков и подсчёт по публикации используют post как первый ключ.
likeModelSchema.index({ post: 1, createdAt: -1, _id: -1 });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const likeModel = model("Like", likeModelSchema);
