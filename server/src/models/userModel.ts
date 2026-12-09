import { model, Schema } from "mongoose";

const userModelSchema = new Schema(
    {
        username: { type: String, required: true, unique: true, lowercase: true, trim: true },
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            select: false,
        },
        fullName: { type: String, required: true, trim: true },
        // Время последней смены имени задаётся только сервером.
        fullNameChangedAt: { type: Date, select: false },
        passwordHash: { type: String, required: true, select: false },
        credentialVersion: { type: Number, default: 0, select: false },
        passwordResetHash: { type: String, select: false },
        passwordResetExpiresAt: { type: Date, select: false },
        passwordResetRequestedAt: { type: Date, select: false },
        bio: { type: String, default: "" },
        website: { type: String, default: null },
        profileImage: { type: String, default: null },
    },
    { timestamps: true },
);

// Индекс ускоряет поиск одноразового токена. TTL на коллекции User удалил бы сам аккаунт.
userModelSchema.index({ passwordResetHash: 1 }, { sparse: true, unique: true });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const userModel = model("User", userModelSchema);
