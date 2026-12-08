import type { RequestHandler } from "express";
import { followModel } from "../models/followModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { serializeUser } from "../utils/serializeUser.js";
import { validateProfileUpdate } from "../validators/userValidators.js";
import { detectImageMime } from "../utils/imageToDataUrl.js";
import { storeImage, removeStoredImage } from "../services/mediaStorageService.js";

/** Возвращает публичный профиль и реальные счётчики постов и подписок. */
export const getUser: RequestHandler = async (req, res) => {
    const userId = req.params.userId;

    if (typeof userId !== "string" || !/^[a-f\d]{24}$/i.test(userId)) {
        res.status(400).json({
            error: { code: "INVALID_USER_ID", message: "Invalid user ID" },
        });
        return;
    }

    const user = await userModel.findById(userId);

    if (!user) {
        res.status(404).json({
            error: { code: "USER_NOT_FOUND", message: "User not found" },
        });
        return;
    }

    // Публичный просмотр остаётся доступным без JWT; флаги зрителя определяем только по проверенному токену.
    const viewerId: unknown = res.locals.userId;
    const isSelf = typeof viewerId === "string" && viewerId.toLowerCase() === user._id.toString();

    // Счётчики и факт подписки берём из базы, не доверяя данным клиента.
    const [posts, followers, following, relation] = await Promise.all([
        postModel.countDocuments({ author: user._id }),
        followModel.countDocuments({ following: user._id }),
        followModel.countDocuments({ follower: user._id }),
        typeof viewerId === "string" && !isSelf
            ? followModel.exists({ follower: viewerId, following: user._id })
            : Promise.resolve(null),
    ]);

    res.status(200).json({
        data: {
            user: serializeUser(user),
            counts: { posts, followers, following },
            isSelf,
            isFollowing: relation !== null,
        },
    });
};

/** Изменяет только свой профиль по идентификатору из проверенного JWT. */
export const updateMe: RequestHandler = async (req, res) => {
    const userId: unknown = res.locals.userId;

    if (typeof userId !== "string") {
        res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Authorization is required" },
        });
        return;
    }

    const validation = validateProfileUpdate(req.body ?? {}, Boolean(req.file));
    if (!validation.valid) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid profile data",
                fields: validation.fields,
            },
        });
        return;
    }

    if (req.file && validation.removeProfileImage) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Choose either a new photo or removal",
                fields: { remove_profile_image: "Cannot upload and remove a photo together" },
            },
        });
        return;
    }

    // В body разрешены только поля профиля и явный флаг удаления.
    const changes: Record<string, string | null> = { ...validation.data };

    let previousImage: string | null | undefined;
    const changesImage = Boolean(req.file || validation.removeProfileImage);
    if (changesImage) {
        if (req.file && detectImageMime(req.file.buffer) !== req.file.mimetype) {
            res.status(415).json({
                error: {
                    code: "UNSUPPORTED_IMAGE_TYPE",
                    message: "Only JPEG, PNG and WebP images are supported",
                },
            });
            return;
        }

        const current = await userModel.findById(userId).select("profileImage").lean();
        if (!current) {
            res.status(404).json({ error: { code: "USER_NOT_FOUND", message: "User not found" } });
            return;
        }
        previousImage = current.profileImage;
        if (req.file) {
            const image = await storeImage(
                req.file.buffer,
                req.file.mimetype,
                "avatars",
                current._id.toString(),
            );
            if (!image) throw new Error("Validated image could not be stored");
            changes.profileImage = image;
        } else {
            changes.profileImage = null;
        }
    }

    try {
        // Обновляем только проверенные поля текущего пользователя.
        // Проверяем прежний аватар атомарно: параллельная замена не будет потеряна.
        const filter = changesImage
            ? { _id: userId, profileImage: previousImage ?? null }
            : { _id: userId };
        const user = await userModel.findOneAndUpdate(
            filter,
            { $set: changes },
            { returnDocument: "after", runValidators: true },
        );

        if (!user) {
            if (req.file) await removeStoredImage(changes.profileImage, "avatars", userId);
            if (changesImage && (await userModel.exists({ _id: userId }))) {
                res.status(409).json({
                    error: {
                        code: "PROFILE_IMAGE_CHANGED",
                        message: "Profile photo changed. Reload the page and try again.",
                    },
                });
                return;
            }
            res.status(404).json({
                error: { code: "USER_NOT_FOUND", message: "User not found" },
            });
            return;
        }

        if (changesImage && previousImage !== changes.profileImage) {
            await removeStoredImage(previousImage, "avatars", userId);
        }
        res.status(200).json({ data: { user: serializeUser(user) } });
    } catch (error) {
        // Уникальный индекс защищает username даже при одновременных запросах.
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === 11000
        ) {
            if (req.file) await removeStoredImage(changes.profileImage, "avatars", userId);
            res.status(409).json({
                error: {
                    code: "USER_ALREADY_EXISTS",
                    message: "Username is already in use",
                    fields: { username: "Already in use" },
                },
            });
            return;
        }
        throw error;
    }
};
