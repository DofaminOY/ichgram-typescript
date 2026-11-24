import type { RequestHandler } from "express";
import { commentModel } from "../models/commentModel.js";
import { notificationModel } from "../models/notificationModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { createNotification } from "../services/notificationService.js";
import { validateCommentInput } from "../validators/commentValidators.js";

const COMMENT_EDIT_WINDOW_MS = 10 * 60 * 1000;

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
async function findPost(
    postId: unknown,
    res: Parameters<RequestHandler>[1],
): Promise<string | null> {
    if (!validPostId(postId)) {
        res.status(400).json({ error: { code: "INVALID_POST_ID", message: "Invalid post ID" } });
        return null;
    }
    if (!(await postModel.exists({ _id: postId }))) {
        res.status(404).json({ error: { code: "POST_NOT_FOUND", message: "Post not found" } });
        return null;
    }
    return postId;
}

/** Проверяет ID комментария, чтобы исключить ошибку запроса к MongoDB. */
function validCommentId(
    commentId: unknown,
    res: Parameters<RequestHandler>[1],
): commentId is string {
    if (validPostId(commentId)) return true;
    res.status(400).json({ error: { code: "INVALID_COMMENT_ID", message: "Invalid comment ID" } });
    return false;
}

/** Проверяет, что токен принадлежит существующему аккаунту. */
async function currentAuthorId(res: Parameters<RequestHandler>[1]): Promise<string | null> {
    const userId: unknown = res.locals.userId;
    if (typeof userId === "string" && (await userModel.exists({ _id: userId }))) return userId;
    res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Authorization is required" } });
    return null;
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
    editedAt?: Date | null;
};

/** Выдаёт комментарий без приватных данных и с явным временем редактирования. */
function serializeComment(comment: PopulatedComment) {
    return {
        id: comment._id.toString(),
        postId: comment.post.toString(),
        text: comment.text,
        author: comment.author
            ? {
                  id: comment.author._id.toString(),
                  username: comment.author.username,
                  fullName: comment.author.fullName,
                  profileImage: comment.author.profileImage ?? null,
              }
            : null,
        createdAt: comment.createdAt,
        updatedAt: comment.updatedAt,
        editedAt: comment.editedAt ?? null,
    };
}

/** Возвращает страницу комментариев в хронологическом порядке. */
export const listComments: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId) return;

    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }

    const { page, limit } = pagination;
    const [total, records] = await Promise.all([
        commentModel.countDocuments({ post: postId }),
        commentModel
            .find({ post: postId })
            .sort({ createdAt: 1, _id: 1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate("author", "username fullName profileImage")
            .lean(),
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

    const userId = await currentAuthorId(res);
    if (!userId) return;

    const validation = validateCommentInput(req.body);
    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid comment data",
                fields: validation.fields,
            },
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
            recipientId: post.author.toString(),
            actorId: userId,
            type: "comment",
            postId,
            commentId: created._id.toString(),
        });
    }

    const populated = await commentModel
        .findById(created._id)
        .populate("author", "username fullName profileImage")
        .lean();

    res.status(201).json({
        data: { comment: serializeComment(populated as unknown as PopulatedComment) },
    });
};

/** Возвращает комментарий для проверки прав; чужой комментарий менять нельзя. */
async function findOwnComment(
    postId: string,
    commentId: string,
    userId: string,
    res: Parameters<RequestHandler>[1],
): Promise<boolean> {
    const comment = await commentModel
        .findOne({ _id: commentId, post: postId })
        .select("author")
        .lean();
    if (!comment) {
        res.status(404).json({
            error: { code: "COMMENT_NOT_FOUND", message: "Comment not found" },
        });
        return false;
    }
    if (comment.author.toString() !== userId) {
        res.status(403).json({
            error: { code: "FORBIDDEN", message: "Only the author can change this comment" },
        });
        return false;
    }
    return true;
}

/** Изменяет только текст своего комментария и фиксирует время фактического редактирования. */
export const editComment: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId || !validCommentId(req.params.commentId, res)) return;
    const userId = await currentAuthorId(res);
    if (!userId) return;
    if (!(await findOwnComment(postId, req.params.commentId, userId, res))) return;

    const validation = validateCommentInput(req.body);
    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid comment data",
                fields: validation.fields,
            },
        });
        return;
    }

    // Проверяем десятиминутное окно прямо в атомарном условии MongoDB.
    // Повторное редактирование не продлевает срок с момента создания.
    const updated = await commentModel
        .findOneAndUpdate(
            {
                _id: req.params.commentId,
                post: postId,
                author: userId,
                createdAt: { $gt: new Date(Date.now() - COMMENT_EDIT_WINDOW_MS) },
            },
            { $set: { text: validation.data.text, editedAt: new Date() } },
            { new: true, runValidators: true },
        )
        .populate("author", "username fullName profileImage")
        .lean();
    if (!updated) {
        const stillExists = await commentModel.exists({
            _id: req.params.commentId,
            post: postId,
            author: userId,
        });
        if (stillExists) {
            res.status(403).json({
                error: {
                    code: "COMMENT_EDIT_WINDOW_EXPIRED",
                    message: "Comments can only be edited within 10 minutes of posting",
                },
            });
        } else {
            res.status(404).json({
                error: { code: "COMMENT_NOT_FOUND", message: "Comment not found" },
            });
        }
        return;
    }
    res.status(200).json({
        data: { comment: serializeComment(updated as unknown as PopulatedComment) },
    });
};

/** Удаляет свой комментарий и связанное с ним уведомление. */
export const deleteComment: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId || !validCommentId(req.params.commentId, res)) return;
    const userId = await currentAuthorId(res);
    if (!userId) return;
    if (!(await findOwnComment(postId, req.params.commentId, userId, res))) return;

    const deleted = await commentModel.findOneAndDelete({
        _id: req.params.commentId,
        post: postId,
        author: userId,
    });
    if (!deleted) {
        res.status(404).json({
            error: { code: "COMMENT_NOT_FOUND", message: "Comment not found" },
        });
        return;
    }
    await notificationModel.deleteMany({ comment: deleted._id });
    res.status(200).json({ data: { deleted: true, commentId: deleted._id.toString(), postId } });
};
