import { model, Schema } from "mongoose";

const schema = new Schema(
    {
        comment: { type: Schema.Types.ObjectId, ref: "Comment", required: true },
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },
        post: { type: Schema.Types.ObjectId, ref: "Post", required: true },
    },
    { timestamps: true },
);
// Уникальная связь исключает повторные реакции; post нужен для удаления публикации.
schema.index({ comment: 1, user: 1 }, { unique: true });
schema.index({ post: 1 });
export const commentLikeModel = model("CommentLike", schema);
