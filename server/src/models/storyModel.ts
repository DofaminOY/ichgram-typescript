import { model, Schema } from "mongoose";

export const STORY_LIFETIME_MS = 24 * 60 * 60 * 1000;

// Изображение и просмотры удаляются вместе с документом, без архива.
const storySchema = new Schema(
    {
        author: { type: Schema.Types.ObjectId, ref: "User", required: true },
        image: { type: String, required: true, select: false },
        expiresAt: { type: Date, required: true },
        viewers: { type: [Schema.Types.ObjectId], default: [], select: false },
    },
    { timestamps: true },
);

storySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
storySchema.index({ author: 1, expiresAt: 1, createdAt: 1 });
export const storyModel = model("Story", storySchema);
