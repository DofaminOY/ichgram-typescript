import { Types } from "mongoose";
import { commentLikeModel } from "../models/commentLikeModel.js";
import { commentModel } from "../models/commentModel.js";
import { userModel } from "../models/userModel.js";

type ReactionStats = { likesCount: number; isLiked: boolean };

type CommentPreview = ReactionStats & {
    id: string;
    text: string;
    createdAt: Date;
    author: { id: string; username: string; fullName: string } | null;
};

type PreviewRow = ReactionStats & {
    _id: Types.ObjectId;
    post: Types.ObjectId;
    author: Types.ObjectId;
    text: string;
    createdAt: Date;
};

/** Считает реакции по реальным связям, без отдельного изменяемого счётчика. */
export async function commentReactionStats(ids: string[], viewerId: string | null) {
    if (!ids.length) return new Map<string, ReactionStats>();
    const viewer = viewerId ? new Types.ObjectId(viewerId) : null;
    const rows = await commentLikeModel.aggregate<{
        _id: Types.ObjectId;
        likesCount: number;
        isLiked: number;
    }>([
        { $match: { comment: { $in: ids.map((id) => new Types.ObjectId(id)) } } },
        {
            $group: {
                _id: "$comment",
                likesCount: { $sum: 1 },
                isLiked: { $max: { $cond: [{ $eq: ["$user", viewer] }, 1, 0] } },
            },
        },
    ]);
    return new Map<string, ReactionStats>(
        rows.map((row) => [
            row._id.toString(),
            { likesCount: row.likesCount, isLiked: Boolean(row.isLiked) },
        ]),
    );
}

/** Пакетное чтение превью для страницы ленты. Ответы в рейтинге не участвуют. */
export async function topCommentPreviews(postIds: Types.ObjectId[], viewerId: string | null) {
    if (!postIds.length) return new Map<string, CommentPreview>();
    const viewer = viewerId ? new Types.ObjectId(viewerId) : null;
    const rows = await commentModel
        .aggregate<PreviewRow>([
            { $match: { post: { $in: postIds }, parentComment: null } },
            {
                $lookup: {
                    from: commentLikeModel.collection.name,
                    localField: "_id",
                    foreignField: "comment",
                    pipeline: [
                        {
                            $group: {
                                _id: null,
                                count: { $sum: 1 },
                                liked: { $max: { $cond: [{ $eq: ["$user", viewer] }, 1, 0] } },
                            },
                        },
                    ],
                    as: "reactions",
                },
            },
            {
                $set: {
                    likesCount: { $ifNull: [{ $first: "$reactions.count" }, 0] },
                    isLiked: { $eq: [{ $ifNull: [{ $first: "$reactions.liked" }, 0] }, 1] },
                },
            },
            {
                $group: {
                    _id: "$post",
                    winner: {
                        $top: {
                            sortBy: { likesCount: -1, createdAt: -1, _id: -1 },
                            output: "$$ROOT",
                        },
                    },
                },
            },
            { $replaceRoot: { newRoot: "$winner" } },
            {
                $project: {
                    _id: 1,
                    post: 1,
                    author: 1,
                    text: 1,
                    createdAt: 1,
                    likesCount: 1,
                    isLiked: 1,
                },
            },
        ])
        .allowDiskUse(true);
    if (!rows.length) return new Map<string, CommentPreview>();

    // Не загружаем изображения профилей в превью комментария.
    const authors = await userModel
        .find({ _id: { $in: rows.map((row) => row.author) } })
        .select("username fullName")
        .lean();
    const byId = new Map(authors.map((author) => [author._id.toString(), author]));
    return new Map<string, CommentPreview>(
        rows.map((row) => {
            const author = byId.get(row.author.toString());
            return [
                row.post.toString(),
                {
                    id: row._id.toString(),
                    text: row.text,
                    createdAt: row.createdAt,
                    author: author
                        ? {
                              id: author._id.toString(),
                              username: author.username,
                              fullName: author.fullName,
                          }
                        : null,
                    likesCount: row.likesCount,
                    isLiked: row.isLiked,
                },
            ];
        }),
    );
}

/** Подтверждённое сервером состояние превью после изменения комментариев. */
export async function commentSummary(postId: string, viewerId: string | null) {
    const objectId = new Types.ObjectId(postId);
    const [commentsCount, previews] = await Promise.all([
        commentModel.countDocuments({ post: objectId }),
        topCommentPreviews([objectId], viewerId),
    ]);
    return { commentsCount, previewComment: previews.get(objectId.toHexString()) ?? null };
}
