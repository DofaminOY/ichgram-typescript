import { model, Schema } from "mongoose";

// Только хеш идентификатора доставки, без текста и участников переписки.
const schema = new Schema(
    {
        _id: { type: String, required: true },
        expiresAt: { type: Date, required: true },
    },
    { versionKey: false },
);
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const deletedMessageReceiptModel = model("DeletedMessageReceipt", schema);
