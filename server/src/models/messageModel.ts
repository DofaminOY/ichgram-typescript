import { model, Schema } from "mongoose";

const messageModelSchema = new Schema({
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true },
    clientMessageId: { type: String, required: true },
}, { timestamps: true });
messageModelSchema.index({ sender: 1, clientMessageId: 1 }, { unique: true });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const messageModel = model("Message", messageModelSchema);
