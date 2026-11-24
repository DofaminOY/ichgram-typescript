import { model, Schema } from "mongoose";

const postModelSchema = new Schema(
    {
        author: { type: Schema.Types.ObjectId, ref: "User", required: true },
        caption: { type: String, default: "" },
        image: { type: String, required: true },
    },
    { timestamps: true },
);

// Ускоряем общую ленту и список публикаций конкретного автора.
postModelSchema.index({ createdAt: -1, _id: -1 });
postModelSchema.index({ author: 1, createdAt: -1, _id: -1 });

/** Экспортирует модель Mongoose для работы с соответствующей коллекцией. */
export const postModel = model("Post", postModelSchema);
