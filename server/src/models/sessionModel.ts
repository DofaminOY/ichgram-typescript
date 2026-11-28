import { model, Schema } from "mongoose";

// Храним только хеш случайного refresh-токена, а не сам токен.
const schema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    refreshHash: { type: String, required: true, unique: true },
    credentialVersion: { type: Number, default: 0 },
    lastActivityAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
});
// TTL очищает старые записи; проверка доступа не зависит от времени очистки MongoDB.
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const sessionModel = model("Session", schema);
