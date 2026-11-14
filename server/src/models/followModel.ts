import { model, Schema } from "mongoose";

const followModelSchema = new Schema({
    follower: { type: Schema.Types.ObjectId, ref: "User", required: true },
    following: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
followModelSchema.index({ follower: 1, following: 1 }, { unique: true });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const followModel = model("Follow", followModelSchema);
