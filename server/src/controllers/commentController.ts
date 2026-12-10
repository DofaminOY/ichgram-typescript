import type { RequestHandler } from "express";
import { notifyNotificationsChanged } from "../sockets/notificationEvents.js";
import { Types } from "mongoose";
import { commentLikeModel } from "../models/commentLikeModel.js";
import { commentReactionStats, commentSummary } from "../services/commentReactionService.js";
import { commentModel } from "../models/commentModel.js";
import { notificationModel } from "../models/notificationModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { createNotification } from "../services/notificationService.js";
import {
    validateCommentInput,
    validateCreateCommentInput,
} from "../validators/commentValidators.js";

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
    parentComment?: { toString(): string } | null;
    replyTo?: Pick<PublicAuthor, "_id" | "username"> | null;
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
        parentCommentId: comment.parentComment?.toString() ?? null,
        replyTo: comment.replyTo
            ? { id: comment.replyTo._id.toString(), username: comment.replyTo.username }
            : null,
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
    // Курсор не зависит от существования последней записи: удаление не сдвигает страницы.
    const cursor = req.query.cursor;
    let after: { date: Date; id: Types.ObjectId } | undefined;
    if (cursor !== undefined) {
        const match =
            typeof cursor === "string" &&
            /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z):([a-f\d]{24})$/i.exec(cursor);
        if (!match || !match[1] || !match[2] || !Number.isFinite(Date.parse(match[1]))) {
            res.status(400).json({
                error: { code: "INVALID_PAGINATION", message: "Invalid cursor" },
            });
            return;
        }
        after = { date: new Date(match[1]), id: new Types.ObjectId(match[2]) };
    }
    const query = after
        ? {
              post: postId,
              $or: [
                  { createdAt: { $gt: after.date } },
                  { createdAt: after.date, _id: { $gt: after.id } },
              ],
          }
        : { post: postId };
    const [total, records] = await Promise.all([
        commentModel.countDocuments({ post: postId }),
        commentModel
            .find(query)
            .sort({ createdAt: 1, _id: 1 })
            .skip(after ? 0 : (page - 1) * limit)
            .limit(limit + 1)
            .populate("author", "username fullName profileImage")
            .populate("replyTo", "username")
            .lean(),
    ]);

    const hasMore = records.length > limit;
    const pageComments = (records.slice(0, limit) as unknown as PopulatedComment[]).map(
        serializeComment,
    );
    const stats = await commentReactionStats(
        pageComments.map((comment) => comment.id),
        res.locals.userId ?? null,
    );
    const comments = pageComments.map((comment) => ({
        ...comment,
        ...(stats.get(comment.id) ?? { likesCount: 0, isLiked: false }),
    }));
    const last = comments.at(-1);
    res.status(200).json({
        data: { postId, comments },
        meta: {
            page,
            limit,
            total,
            hasMore,
            nextCursor: hasMore && last ? `${last.createdAt.toISOString()}:${last.id}` : null,
        },
    });
};

/** Добавляет комментарий только от пользователя, указанного в JWT. */
export const createComment: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId) return;

    const userId = await currentAuthorId(res);
    if (!userId) return;

    const validation = validateCreateCommentInput(req.body);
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

    // Проверяем, что адресат действительно написал комментарий в этой публикации.
    const target = validation.data.replyToCommentId
        ? await commentModel
              .findOne({ _id: validation.data.replyToCommentId, post: postId })
              .select("author parentComment")
              .lean()
        : null;
    if (validation.data.replyToCommentId && !target) {
        res.status(404).json({
            error: { code: "COMMENT_NOT_FOUND", message: "Comment not found" },
        });
        return;
    }
    // Свойство author берём из JWT. Ответ на ответ остаётся в той же ветке.
    const created = await commentModel.create({
        post: postId,
        author: userId,
        text: validation.data.text,
        parentComment: target ? (target.parentComment ?? target._id) : null,
        replyTo: target?.author ?? null,
    });
    const post = await postModel.findById(postId).select("author");
    if (!post) {
        // Публикация могла быть удалена между проверкой и созданием комментария.
        await commentModel.deleteOne({ _id: created._id });
        res.status(404).json({ error: { code: "POST_NOT_FOUND", message: "Post not found" } });
        return;
    }
    const recipient = target?.author.toString();
    const postOwner = post.author.toString();
    // Владелец поста по-прежнему получает комментарии. Адресат получает Reply;
    // если это один пользователь, отправляем только одно уведомление.
    if (recipient && (await userModel.exists({ _id: recipient }))) {
        await createNotification({
            recipientId: recipient,
            actorId: userId,
            type: "reply",
            postId,
            commentId: created._id.toString(),
        });
        if (recipient !== userId) notifyNotificationsChanged(req, recipient);
    }
    if (postOwner !== recipient) {
        await createNotification({
            recipientId: postOwner,
            actorId: userId,
            type: "comment",
            postId,
            commentId: created._id.toString(),
        });
        if (postOwner !== userId) notifyNotificationsChanged(req, postOwner);
    }

    const populated = await commentModel
        .findById(created._id)
        .populate("author", "username fullName profileImage")
        .populate("replyTo", "username")
        .lean();

    if (!populated) {
        res.status(404).json({
            error: { code: "COMMENT_NOT_FOUND", message: "Comment not found" },
        });
        return;
    }
    const comment = serializeComment(populated as unknown as PopulatedComment);
    const stats = await commentReactionStats([comment.id], userId);
    res.status(201).json({
        data: {
            comment: {
                ...comment,
                ...(stats.get(comment.id) ?? { likesCount: 0, isLiked: false }),
            },
            ...(await commentSummary(postId, userId)),
        },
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
            { returnDocument: "after", runValidators: true },
        )
        .populate("author", "username fullName profileImage")
        .populate("replyTo", "username")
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
    const comment = serializeComment(updated as unknown as PopulatedComment);
    const stats = await commentReactionStats([comment.id], userId);
    res.status(200).json({
        data: {
            comment: {
                ...comment,
                ...(stats.get(comment.id) ?? { likesCount: 0, isLiked: false }),
            },
            ...(await commentSummary(postId, userId)),
        },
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
    // Ответы других авторов не удаляем: интерфейс сохраняет ветку с отметкой об удалении.
    await Promise.all([
        notificationModel.deleteMany({ comment: deleted._id }),
        commentLikeModel.deleteMany({ comment: deleted._id }),
    ]);
    res.status(200).json({
        data: {
            deleted: true,
            commentId: deleted._id.toString(),
            postId,
            ...(await commentSummary(postId, userId)),
        },
    });
};

/** Получает конкретный комментарий для перехода из превью без обхода всех страниц. */
export const getComment: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId || !validCommentId(req.params.commentId, res)) return;
    const record = await commentModel
        .findOne({ _id: req.params.commentId, post: postId })
        .populate("author", "username fullName profileImage")
        .populate("replyTo", "username")
        .lean();
    if (!record) {
        res.status(404).json({
            error: { code: "COMMENT_NOT_FOUND", message: "Comment not found" },
        });
        return;
    }
    const comment = serializeComment(record as unknown as PopulatedComment);
    const stats = await commentReactionStats([comment.id], res.locals.userId ?? null);
    res.json({
        data: {
            comment: {
                ...comment,
                ...(stats.get(comment.id) ?? { likesCount: 0, isLiked: false }),
            },
        },
    });
};

/** Идемпотентная установка или удаление реакции на комментарий. */
export const setCommentLike: RequestHandler = async (req, res) => {
    const postId = await findPost(req.params.postId, res);
    if (!postId || !validCommentId(req.params.commentId, res)) return;
    const userId = await currentAuthorId(res);
    if (!userId) return;
    const commentId = new Types.ObjectId(req.params.commentId).toHexString();
    const filter = { comment: commentId, user: userId, post: postId };
    const exists = () => commentModel.exists({ _id: commentId, post: postId });
    if (!(await exists())) {
        res.status(404).json({
            error: { code: "COMMENT_NOT_FOUND", message: "Comment not found" },
        });
        return;
    }
    if (req.method === "PUT") {
        try {
            await commentLikeModel.updateOne(filter, { $setOnInsert: filter }, { upsert: true });
        } catch (error) {
            if (!(
                typeof error === "object" &&
                error !== null &&
                "code" in error &&
                error.code === 11000
            ))
                throw error;
        }
    } else {
        await commentLikeModel.deleteOne(filter);
    }
    // Если комментарий или пост удалён одновременно, не оставляем новую связь.
    if (!(await exists()) || !(await postModel.exists({ _id: postId }))) {
        await commentLikeModel.deleteOne(filter);
        res.status(404).json({
            error: { code: "COMMENT_NOT_FOUND", message: "Comment not found" },
        });
        return;
    }
    const [stats, summary] = await Promise.all([
        commentReactionStats([commentId], userId),
        commentSummary(postId, userId),
    ]);
    res.json({
        data: {
            commentId,
            ...(stats.get(commentId) ?? { likesCount: 0, isLiked: false }),
            ...summary,
        },
    });
};
