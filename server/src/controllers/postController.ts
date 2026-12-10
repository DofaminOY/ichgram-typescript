import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { commentLikeModel } from "../models/commentLikeModel.js";
import { topCommentPreviews } from "../services/commentReactionService.js";
import { commentModel } from "../models/commentModel.js";
import { likeModel } from "../models/likeModel.js";
import { notificationModel } from "../models/notificationModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { detectImageMime } from "../utils/imageToDataUrl.js";
import { storeImage, removeStoredImage } from "../services/mediaStorageService.js";
import { validatePostInput } from "../validators/postValidators.js";

/** Представление документа с заполненными публичными данными автора. */
type PopulatedPost = {
    _id: Types.ObjectId;
    author: {
        _id: Types.ObjectId;
        username: string;
        fullName: string;
        profileImage?: string | null;
    };
    caption: string;
    image: string;
    createdAt: Date;
    updatedAt: Date;
};

type Counts = { likesCount: number; commentsCount: number; isLiked: boolean };

/** Получает идентификатор только из проверенного JWT. */
function currentUserId(res: { locals: Record<string, unknown> }): string | null {
    return typeof res.locals.userId === "string" ? res.locals.userId : null;
}

/** Проверяет MongoDB ObjectId без неявных преобразований строк. */
function isValidId(value: unknown): value is string {
    return typeof value === "string" && /^[\da-f]{24}$/i.test(value);
}

/** Читает ограниченную пагинацию для Home Feed и списка автора. */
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

/** Формирует JSON-представление поста без приватных полей пользователя. */
function serializePost(post: PopulatedPost, viewerId: string | null, counts: Counts) {
    return {
        id: post._id.toString(),
        author: {
            id: post.author._id.toString(),
            username: post.author.username,
            fullName: post.author.fullName,
            profileImage: post.author.profileImage ?? null,
        },
        caption: post.caption,
        image: post.image,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        isOwner: viewerId !== null && post.author._id.toString() === viewerId,
        isLiked: counts.isLiked,
        likesCount: counts.likesCount,
        commentsCount: counts.commentsCount,
    };
}

/** Возвращает счётчики и флаг лайка одним набором запросов для страницы постов. */
async function serializePosts(
    posts: PopulatedPost[],
    viewerId: string | null,
    includePreview = false,
) {
    if (posts.length === 0) return [];
    const ids = posts.map((post) => post._id);

    const [likes, comments, ownLikes, previews] = await Promise.all([
        likeModel.aggregate<{ _id: Types.ObjectId; count: number }>([
            { $match: { post: { $in: ids } } },
            { $group: { _id: "$post", count: { $sum: 1 } } },
        ]),
        commentModel.aggregate<{ _id: Types.ObjectId; count: number }>([
            { $match: { post: { $in: ids } } },
            { $group: { _id: "$post", count: { $sum: 1 } } },
        ]),
        viewerId
            ? likeModel
                  .find({ user: viewerId, post: { $in: ids } })
                  .select("post")
                  .lean()
            : Promise.resolve([]),
        includePreview ? topCommentPreviews(ids, viewerId) : Promise.resolve(new Map()),
    ]);

    const likesCount = new Map(likes.map((entry) => [entry._id.toString(), entry.count]));
    const commentsCount = new Map(comments.map((entry) => [entry._id.toString(), entry.count]));
    const likedIds = new Set(ownLikes.map((like) => like.post.toString()));

    return posts.map((post) => {
        const id = post._id.toString();
        return {
            ...serializePost(post, viewerId, {
                likesCount: likesCount.get(id) ?? 0,
                commentsCount: commentsCount.get(id) ?? 0,
                isLiked: likedIds.has(id),
            }),
            ...(includePreview ? { previewComment: previews.get(id) ?? null } : {}),
        };
    });
}

/** Проверяет идентификатор и возвращает готовый API-ответ с ошибкой. */
function rejectBadId(postId: unknown, res: Parameters<RequestHandler>[1]): postId is string {
    if (isValidId(postId)) return true;
    res.status(400).json({ error: { code: "INVALID_POST_ID", message: "Invalid post ID" } });
    return false;
}

/** Возвращает Home Feed: новые посты первыми, с ограниченной пагинацией. */
export const listPosts: RequestHandler = async (req, res) => {
    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }

    const { page, limit } = pagination;
    const [total, posts] = await Promise.all([
        postModel.countDocuments(),
        postModel
            .find()
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate("author", "username fullName profileImage")
            .lean(),
    ]);

    res.status(200).json({
        data: {
            posts: await serializePosts(
                posts as unknown as PopulatedPost[],
                currentUserId(res),
                true,
            ),
        },
        meta: { page, limit, total, hasMore: page * limit < total },
    });
};

/** Случайная выборка Explore; exclude предотвращает повторы при дозагрузке. */
export const explorePosts: RequestHandler = async (req, res) => {
    const pagination = readPagination({ limit: req.query.limit });
    if (!pagination) {
        res.status(400).json({ error: { code: "INVALID_PAGINATION", message: "Invalid limit" } });
        return;
    }

    const rawExclude = req.query.exclude;
    if (rawExclude !== undefined && typeof rawExclude !== "string") {
        res.status(400).json({
            error: { code: "INVALID_EXCLUDE", message: "Invalid excluded IDs" },
        });
        return;
    }

    const excluded = rawExclude ? rawExclude.split(",") : [];
    if (excluded.length > 100 || excluded.some((id) => !isValidId(id))) {
        res.status(400).json({
            error: { code: "INVALID_EXCLUDE", message: "Invalid excluded IDs" },
        });
        return;
    }

    const filter =
        excluded.length > 0 ? { _id: { $nin: excluded.map((id) => new Types.ObjectId(id)) } } : {};
    const [total, sampled] = await Promise.all([
        postModel.countDocuments(filter),
        postModel.aggregate([{ $match: filter }, { $sample: { size: pagination.limit } }]),
    ]);
    const posts = await postModel.populate(sampled, {
        path: "author",
        select: "username fullName profileImage",
    });

    res.status(200).json({
        data: {
            posts: await serializePosts(posts as unknown as PopulatedPost[], currentUserId(res)),
        },
        meta: { limit: pagination.limit, total, hasMore: total > posts.length },
    });
};

/** Создаёт публикацию только для пользователя из JWT. */
export const createPost: RequestHandler = async (req, res) => {
    const userId = currentUserId(res);
    if (!userId || !isValidId(userId)) {
        res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Authorization is required" },
        });
        return;
    }

    const validation = validatePostInput(req.body ?? {});
    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid post data",
                fields: validation.fields,
            },
        });
        return;
    }
    if (!req.file) {
        res.status(400).json({
            error: { code: "IMAGE_REQUIRED", message: "Post image is required" },
        });
        return;
    }

    if (detectImageMime(req.file.buffer) !== req.file.mimetype) {
        res.status(415).json({
            error: {
                code: "UNSUPPORTED_IMAGE_TYPE",
                message: "Only JPEG, PNG and WebP images are supported",
            },
        });
        return;
    }

    if (!(await userModel.exists({ _id: userId }))) {
        res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Account no longer exists" },
        });
        return;
    }

    const postId = new Types.ObjectId();
    const image = await storeImage(req.file.buffer, req.file.mimetype, "posts", postId.toString());
    if (!image) throw new Error("Validated image could not be stored");
    const created = await postModel.create({
        _id: postId,
        author: userId,
        caption: validation.data.caption ?? "",
        image,
    });
    const post = await postModel
        .findById(created._id)
        .populate("author", "username fullName profileImage")
        .lean();

    res.status(201).json({
        data: {
            post: (await serializePosts([post as unknown as PopulatedPost], userId))[0],
        },
    });
};

/** Возвращает пост, статистику и права текущего пользователя. */
export const getPost: RequestHandler = async (req, res) => {
    if (!rejectBadId(req.params.postId, res)) return;

    const post = await postModel
        .findById(req.params.postId)
        .populate("author", "username fullName profileImage")
        .lean();
    if (!post) {
        res.status(404).json({ error: { code: "POST_NOT_FOUND", message: "Post not found" } });
        return;
    }

    res.status(200).json({
        data: {
            post: (await serializePosts([post as unknown as PopulatedPost], currentUserId(res)))[0],
        },
    });
};

/** Редактирует подпись и, при необходимости, изображение только своего поста. */
export const editPost: RequestHandler = async (req, res) => {
    if (!rejectBadId(req.params.postId, res)) return;

    const post = await postModel.findById(req.params.postId);
    if (!post) {
        res.status(404).json({ error: { code: "POST_NOT_FOUND", message: "Post not found" } });
        return;
    }

    const userId = currentUserId(res);
    if (!userId || post.author.toString() !== userId) {
        res.status(403).json({
            error: { code: "FORBIDDEN", message: "Only the author can edit this post" },
        });
        return;
    }

    const validation = validatePostInput(req.body ?? {}, !req.file);
    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid post data",
                fields: validation.fields,
            },
        });
        return;
    }

    const previousImage = post.image;
    if (req.file) {
        const image = await storeImage(
            req.file.buffer,
            req.file.mimetype,
            "posts",
            post._id.toString(),
        );
        if (!image) {
            res.status(415).json({
                error: {
                    code: "UNSUPPORTED_IMAGE_TYPE",
                    message: "Only JPEG, PNG and WebP images are supported",
                },
            });
            return;
        }
        post.image = image;
    }

    if (validation.data.caption !== undefined) post.caption = validation.data.caption;
    await post.save();
    if (req.file && previousImage !== post.image) {
        await removeStoredImage(previousImage, "posts", post._id.toString());
    }
    const updated = await postModel
        .findById(post._id)
        .populate("author", "username fullName profileImage")
        .lean();

    res.status(200).json({
        data: { post: (await serializePosts([updated as unknown as PopulatedPost], userId))[0] },
    });
};

/** Удаляет только свою публикацию и связанные социальные записи. */
export const deletePost: RequestHandler = async (req, res) => {
    if (!rejectBadId(req.params.postId, res)) return;

    const post = await postModel.findById(req.params.postId);
    if (!post) {
        res.status(404).json({ error: { code: "POST_NOT_FOUND", message: "Post not found" } });
        return;
    }

    const userId = currentUserId(res);
    if (!userId || post.author.toString() !== userId) {
        res.status(403).json({
            error: { code: "FORBIDDEN", message: "Only the author can delete this post" },
        });
        return;
    }

    const deleted = await postModel.findOneAndDelete({ _id: post._id, author: userId });
    if (!deleted) {
        res.status(404).json({ error: { code: "POST_NOT_FOUND", message: "Post not found" } });
        return;
    }
    await removeStoredImage(deleted.image, "posts", deleted._id.toString());
    await Promise.all([
        likeModel.deleteMany({ post: post._id }),
        commentModel.deleteMany({ post: post._id }),
        commentLikeModel.deleteMany({ post: post._id }),
        notificationModel.deleteMany({ post: post._id }),
    ]);

    res.status(200).json({ data: { deleted: true, postId: post._id.toString() } });
};

/** Показывает публикации выбранного автора на его публичной странице. */
export const listUserPosts: RequestHandler = async (req, res) => {
    const userId = req.params.userId;
    if (!isValidId(userId)) {
        res.status(400).json({ error: { code: "INVALID_USER_ID", message: "Invalid user ID" } });
        return;
    }

    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }

    if (!(await userModel.exists({ _id: userId }))) {
        res.status(404).json({ error: { code: "USER_NOT_FOUND", message: "User not found" } });
        return;
    }

    const { page, limit } = pagination;
    const filter = { author: userId };
    const [total, posts] = await Promise.all([
        postModel.countDocuments(filter),
        postModel
            .find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate("author", "username fullName profileImage")
            .lean(),
    ]);

    res.status(200).json({
        data: {
            posts: await serializePosts(posts as unknown as PopulatedPost[], currentUserId(res)),
        },
        meta: { page, limit, total, hasMore: page * limit < total },
    });
};
