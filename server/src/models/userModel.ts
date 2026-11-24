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
        passwordHash: { type: String, required: true, select: false },
        bio: { type: String, default: "" },
        website: { type: String, default: null },
        profileImage: { type: String, default: null },
    },
    { timestamps: true },
);

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const userModel = model("User", userModelSchema);
