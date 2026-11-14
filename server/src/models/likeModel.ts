import { model, Schema } from "mongoose";

const likeModelSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    post: { type: Schema.Types.ObjectId, ref: "Post", required: true },
}, { timestamps: true });
likeModelSchema.index({ user: 1, post: 1 }, { unique: true });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const likeModel = model("Like", likeModelSchema);
