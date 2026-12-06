import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { followModel } from "../models/followModel.js";
import { userModel } from "../models/userModel.js";
import { storyModel, STORY_LIFETIME_MS } from "../models/storyModel.js";
import { detectImageMime } from "../utils/imageToDataUrl.js";
import { storeImage, signMedia, removeStoredImage } from "../services/mediaStorageService.js";

type StorySummary = { id: Types.ObjectId; createdAt: Date; expiresAt: Date; viewed: boolean };
type StoryGroup = { _id: Types.ObjectId; stories: StorySummary[]; latest: Date; own: boolean };

/** Проверяет идентификатор до передачи в MongoDB. */
function validId(value: unknown): value is string {
    return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

/** Возвращает только активные истории; изображения загружаются отдельно. */
export const listStories: RequestHandler = async (req, res) => {
    const viewer = new Types.ObjectId(res.locals.userId as string);
    const authorId = req.query.authorId;
    if (authorId !== undefined && !validId(authorId)) {
        res.status(400).json({
            error: { code: "INVALID_AUTHOR_ID", message: "Invalid author ID" },
        });
        return;
    }
    const authors =
        typeof authorId === "string"
            ? [new Types.ObjectId(authorId)]
            : [
                  viewer,
                  ...(await followModel.find({ follower: viewer }).select("following").lean()).map(
                      (item) => item.following,
                  ),
              ];
    const groups = await storyModel.aggregate<StoryGroup>([
        { $match: { author: { $in: authors }, expiresAt: { $gt: new Date() } } },
        {
            $project: {
                author: 1,
                createdAt: 1,
                expiresAt: 1,
                viewed: { $in: [viewer, { $ifNull: ["$viewers", []] }] },
            },
        },
        { $sort: { createdAt: 1, _id: 1 } },
        {
            $group: {
                _id: "$author",
                latest: { $max: "$createdAt" },
                stories: {
                    $push: {
                        id: "$_id",
                        createdAt: "$createdAt",
                        expiresAt: "$expiresAt",
                        viewed: "$viewed",
                    },
                },
            },
        },
        { $addFields: { own: { $eq: ["$_id", viewer] } } },
        { $sort: { own: -1, latest: -1, _id: 1 } },
        { $limit: 30 },
    ]);
    const users = await userModel
        .find({ _id: { $in: groups.map((group) => group._id) } })
        .select("username profileImage")
        .lean();
    const byId = new Map(users.map((user) => [String(user._id), user]));
    const result = groups.flatMap((group) => {
        const user = byId.get(String(group._id));
        if (!user) return [];
        return [
            {
                author: {
                    id: String(user._id),
                    username: user.username,
                    profileImage: user.profileImage ?? null,
                },
                stories: group.stories,
            },
        ];
    });
    res.json({ data: { groups: result } });
};

/** Сохраняет фотографию с серверным сроком жизни, а не временем клиента. */
export const createStory: RequestHandler = async (req, res) => {
    if (!req.file || detectImageMime(req.file.buffer) !== req.file.mimetype) {
        res.status(415).json({
            error: { code: "INVALID_IMAGE", message: "Choose a JPEG, PNG or WebP image" },
        });
        return;
    }
    const author = res.locals.userId as string;
    const now = new Date();
    // Ограничиваем обычную последовательную загрузку; это не транзакционная квота.
    if ((await storyModel.countDocuments({ author, expiresAt: { $gt: now } })) >= 10) {
        res.status(409).json({
            error: { code: "STORY_LIMIT", message: "You can have up to 10 active stories" },
        });
        return;
    }
    const storyId = new Types.ObjectId();
    const image = await storeImage(
        req.file.buffer,
        req.file.mimetype,
        "stories",
        storyId.toString(),
    );
    if (!image) throw new Error("Validated image could not be stored");
    const story = await storyModel.create({
        _id: storyId,
        author,
        image,
        expiresAt: new Date(now.getTime() + STORY_LIFETIME_MS),
    });
    res.status(201).json({
        data: {
            story: {
                id: String(story._id),
                createdAt: story.createdAt,
                expiresAt: story.expiresAt,
                viewed: false,
            },
        },
    });
};

/** Не выдаёт просроченное медиа даже до физического удаления TTL. */
export const getStory: RequestHandler = async (req, res) => {
    if (!validId(req.params.storyId)) {
        res.status(400).json({ error: { code: "INVALID_STORY_ID", message: "Invalid story ID" } });
        return;
    }
    const story = await storyModel
        .findOne({ _id: req.params.storyId, expiresAt: { $gt: new Date() } })
        .select("+image")
        .lean();
    if (
        !story ||
        !(await userModel.exists({ _id: story.author })) ||
        story.expiresAt.getTime() <= Date.now()
    ) {
        res.status(404).json({
            error: { code: "STORY_UNAVAILABLE", message: "Story is no longer available" },
        });
        return;
    }
    const image = await signMedia(story.image, "stories", String(story._id), story.expiresAt);
    if (!image) {
        res.status(404).json({
            error: { code: "STORY_UNAVAILABLE", message: "Story is no longer available" },
        });
        return;
    }
    res.json({
        data: { story: { id: String(story._id), image, expiresAt: story.expiresAt } },
    });
};

/** Идемпотентно отмечает просмотр только для текущего пользователя JWT. */
export const viewStory: RequestHandler = async (req, res) => {
    if (!validId(req.params.storyId)) {
        res.status(400).json({ error: { code: "INVALID_STORY_ID", message: "Invalid story ID" } });
        return;
    }
    const story = await storyModel.updateOne(
        { _id: req.params.storyId, expiresAt: { $gt: new Date() } },
        { $addToSet: { viewers: new Types.ObjectId(res.locals.userId as string) } },
    );
    if (!story.matchedCount) {
        res.status(404).json({
            error: { code: "STORY_UNAVAILABLE", message: "Story is no longer available" },
        });
        return;
    }
    res.json({ data: { viewed: true } });
};

/** Удаляет историю только по совпадению автора и текущего пользователя. */
export const deleteStory: RequestHandler = async (req, res) => {
    if (!validId(req.params.storyId)) {
        res.status(400).json({ error: { code: "INVALID_STORY_ID", message: "Invalid story ID" } });
        return;
    }
    const result = await storyModel
        .findOneAndDelete({
            _id: req.params.storyId,
            author: res.locals.userId,
        })
        .select("+image");
    if (!result) {
        res.status(404).json({
            error: { code: "STORY_UNAVAILABLE", message: "Story is no longer available" },
        });
        return;
    }
    await removeStoredImage(result.image, "stories", String(result._id));
    res.json({ data: { deleted: true } });
};
