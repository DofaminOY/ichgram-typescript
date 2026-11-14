import { model, Schema } from "mongoose";

const postModelSchema = new Schema({
    author: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    caption: { type: String, default: "" }, image: { type: String, required: true },
}, { timestamps: true });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const postModel = model("Post", postModelSchema);
