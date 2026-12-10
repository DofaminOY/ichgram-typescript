import type { RequestHandler, Response } from "express";
import { followModel } from "../models/followModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { serializeUser } from "../utils/serializeUser.js";
import { validateProfileUpdate } from "../validators/userValidators.js";
import { detectImageMime } from "../utils/imageToDataUrl.js";
import { storeImage, removeStoredImage } from "../services/mediaStorageService.js";

const FULL_NAME_COOLDOWN_MS = 15 * 24 * 60 * 60 * 1000;

/** Дата доступна только владельцу; старые аккаунты могут изменить имя сразу. */
function fullNameChangeAvailableAt(changedAt: Date | null | undefined): string | null {
    return changedAt ? new Date(changedAt.getTime() + FULL_NAME_COOLDOWN_MS).toISOString() : null;
}

function sendFullNameCooldown(res: Response, availableAt: string) {
    const message = `You can change your full name again after ${availableAt.replace("T", " ").replace("Z", "")} UTC. Reload your profile to see the current name.`;
    res.status(409).json({
        error: {
            code: "FULL_NAME_CHANGE_COOLDOWN",
            message,
            fields: { fullName: message },
        },
    });
}

/** Возвращает публичный профиль и реальные счётчики постов и подписок. */
export const getUser: RequestHandler = async (req, res) => {
    const userId = req.params.userId;

    if (typeof userId !== "string" || !/^[a-f\d]{24}$/i.test(userId)) {
        res.status(400).json({
            error: { code: "INVALID_USER_ID", message: "Invalid user ID" },
        });
        return;
    }

    // Приватную дату выбираем только для владельца профиля.
    const viewerId: unknown = res.locals.userId;
    const isSelf = typeof viewerId === "string" && viewerId.toLowerCase() === userId.toLowerCase();
    const query = userModel.findById(userId);
    if (isSelf) query.select("+fullNameChangedAt");
    const user = await query;

    if (!user) {
        res.status(404).json({
            error: { code: "USER_NOT_FOUND", message: "User not found" },
        });
        return;
    }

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
            user: {
                ...serializeUser(user),
                ...(isSelf
                    ? {
                          fullNameChangeAvailableAt: fullNameChangeAvailableAt(
                              user.fullNameChangedAt,
                          ),
                      }
                    : {}),
            },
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
    const changesImage = Boolean(req.file || validation.removeProfileImage);
    const requestedName = validation.data.fullName;
    let previousName: string | undefined;
    let previousImage: string | null | undefined;

    // Проверяем лимит до загрузки аватара; неизменённое имя не расходует лимит.
    if (requestedName !== undefined || changesImage) {
        const current = await userModel
            .findById(userId)
            .select("fullName profileImage +fullNameChangedAt")
            .lean();
        if (!current) {
            res.status(404).json({ error: { code: "USER_NOT_FOUND", message: "User not found" } });
            return;
        }
        previousImage = current.profileImage;
        if (requestedName !== undefined) {
            if (requestedName === current.fullName) {
                // Не перезаписываем имя при параллельном изменении другим запросом.
                delete changes.fullName;
            } else {
                const availableAt = fullNameChangeAvailableAt(current.fullNameChangedAt);
                if (availableAt && Date.parse(availableAt) > Date.now()) {
                    sendFullNameCooldown(res, availableAt);
                    return;
                }
                previousName = current.fullName;
            }
        }
    }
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

        if (req.file) {
            const image = await storeImage(
                req.file.buffer,
                req.file.mimetype,
                "avatars",
                userId.toLowerCase(),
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
        const now = new Date();
        const changesName = previousName !== undefined;
        // Имя и отметка времени обновляются одним атомарным запросом.
        const filter = {
            _id: userId,
            ...(changesImage ? { profileImage: previousImage ?? null } : {}),
            ...(changesName
                ? {
                      fullName: previousName,
                      $or: [
                          { fullNameChangedAt: null },
                          {
                              fullNameChangedAt: {
                                  $lte: new Date(now.getTime() - FULL_NAME_COOLDOWN_MS),
                              },
                          },
                      ],
                  }
                : {}),
        };
        const user = await userModel
            .findOneAndUpdate(
                filter,
                { $set: { ...changes, ...(changesName ? { fullNameChangedAt: now } : {}) } },
                { returnDocument: "after", runValidators: true },
            )
            .select("+fullNameChangedAt");

        if (!user) {
            if (req.file) await removeStoredImage(changes.profileImage, "avatars", userId);
            if (changesName || changesImage) {
                const current = await userModel
                    .findById(userId)
                    .select("fullName profileImage +fullNameChangedAt")
                    .lean();
                if (current) {
                    const availableAt = fullNameChangeAvailableAt(current.fullNameChangedAt);
                    if (changesName && availableAt && Date.parse(availableAt) > Date.now()) {
                        sendFullNameCooldown(res, availableAt);
                        return;
                    }
                    const nameConflict =
                        changesName && (!changesImage || current.fullName !== previousName);
                    res.status(409).json({
                        error: {
                            code: nameConflict ? "PROFILE_NAME_CHANGED" : "PROFILE_IMAGE_CHANGED",
                            message: nameConflict
                                ? "Full name changed. Reload the page and try again."
                                : "Profile photo changed. Reload the page and try again.",
                        },
                    });
                    return;
                }
            }
            res.status(404).json({
                error: { code: "USER_NOT_FOUND", message: "User not found" },
            });
            return;
        }

        if (changesImage && previousImage !== changes.profileImage) {
            await removeStoredImage(previousImage, "avatars", userId);
        }
        res.status(200).json({
            data: {
                user: {
                    ...serializeUser(user),
                    fullNameChangeAvailableAt: fullNameChangeAvailableAt(user.fullNameChangedAt),
                },
            },
        });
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
