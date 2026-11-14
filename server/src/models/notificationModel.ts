import { model, Schema } from "mongoose";

const notificationModelSchema = new Schema({
    recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["like", "comment", "follow"], required: true },
    post: { type: Schema.Types.ObjectId, ref: "Post", default: null },
    comment: { type: Schema.Types.ObjectId, ref: "Comment", default: null },
    readAt: { type: Date, default: null },
}, { timestamps: true });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const notificationModel = model("Notification", notificationModelSchema);
