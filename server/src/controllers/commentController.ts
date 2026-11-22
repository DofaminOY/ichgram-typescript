import type { RequestHandler } from "express";
import { commentModel } from "../models/commentModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { createNotification } from "../services/notificationService.js";
import { validateCommentInput } from "../validators/commentValidators.js";

/** Проверяет правильность MongoDB ObjectId. */
function validPostId(value: unknown): value is string {
    return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

/** Читает страницу комментариев с ограничением до 50 записей. */
function readPagination(query: Record<string, unknown>): { page: number; limit: number } | null {
    const parse = (value: unknown, fallback: number): number | null => {
        if (value === undefined) return fallback;
        if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
        const numberValue = Number(value);
        return Number.isSafeInteger(numberValue) && numberValue <= 100000 ? numberValue : null;
    };
    const page = parse(query.page, 1);
    const limit = parse(query.limit, 20);
    if (page === null || limit === null || limit > 50) return null;
    return { page, limit };
}

/** Проверяет существование поста и отправляет ошибку при необходимости. */
async function findPost(postId: unknown, res: Parameters<RequestHandler>[1]): Promise<string | null> {
    if (!validPostId(postId)) {
        res.status(400).json({ error: { code: "INVALID_POST_ID", message: "Invalid post ID" } });
        return null;
    }
    if (!await postModel.exists({ _id: postId })) {
        res.status(404).json({ error: { code: "POST_NOT_FOUND", message: "Post not found" } });
        return null;
    }
    return postId;
}

type PublicAuthor = {
    _id: { toString(): string };
    username: string;
    fullName: string;
    profileImage?: string | null;
};

type PopulatedComment = {
    _id: { toString(): string };
    post: { toString(): string };
    author: PublicAuthor | null;
    text: string;
    createdAt: Date;
    updatedAt: Date;
};

/** Выдаёт комментарий без email, passwordHash и служебных полей автора. */
function serializeComment(comment: PopulatedComment) {
    return {
        id: comment._id.toString(),
        postId: comment.post.toString(),
        text: comment.text,
        author: comment.author ? {
            id: comment.author._id.toString(),
            username: comment.author.username,
            fullName: comment.author.fullName,
            profileImage: comment.author.profileImage ?? null,
        } : null,
        createdAt: comment.createdAt,
        updatedAt: comment.updatedAt,
    };
}

/** Возвращает страницу комментариев в хронологическом порядке. */
export const listComments: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId) return;

    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({ error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" } });
        return;
    }

    const { page, limit } = pagination;
    const [total, records] = await Promise.all([
        commentModel.countDocuments({ post: postId }),
        commentModel.find({ post: postId }).sort({ createdAt: 1, _id: 1 })
            .skip((page - 1) * limit).limit(limit)
            .populate("author", "username fullName profileImage").lean(),
    ]);

    const comments = (records as unknown as PopulatedComment[]).map(serializeComment);
    res.status(200).json({
        data: { postId, comments },
        meta: { page, limit, total, hasMore: page * limit < total },
    });
};

/** Добавляет комментарий только от пользователя, указанного в JWT. */
export const createComment: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId) return;

    const userId: unknown = res.locals.userId;
    if (typeof userId !== "string" || !await userModel.exists({ _id: userId })) {
        res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Authorization is required" } });
        return;
    }

    const validation = validateCommentInput(req.body);
    if (!validation.valid) {
        res.status(400).json({
            error: { code: "VALIDATION_ERROR", message: "Invalid comment data", fields: validation.fields },
        });
        return;
    }

    // Свойство author берём из JWT; нельзя назначить чужого автора через body.
    const created = await commentModel.create({
        post: postId,
        author: userId,
        text: validation.data.text,
    });
    const post = await postModel.findById(postId).select("author");
    if (post) {
        await createNotification({
            recipientId: post.author.toString(), actorId: userId, type: "comment",
            postId, commentId: created._id.toString(),
        });
    }

    const populated = await commentModel.findById(created._id)
        .populate("author", "username fullName profileImage").lean();

    res.status(201).json({
        data: { comment: serializeComment(populated as unknown as PopulatedComment) },
    });
};
