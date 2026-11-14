import { model, Schema } from "mongoose";

const commentModelSchema = new Schema({
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
    post: { type: Schema.Types.ObjectId, ref: "Post", required: true },
    text: { type: String, required: true },
}, { timestamps: true });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const commentModel = model("Comment", commentModelSchema);
