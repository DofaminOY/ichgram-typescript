import type { RequestHandler } from "express";
import { userModel } from "../models/userModel.js";

/** Экранирует символы регулярных выражений, введённые пользователем. */
function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Читает положительные page и limit (по умолчанию 1 и 20, максимум 50). */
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

/** Ищет пользователей по username и fullName, не раскрывая приватные поля. */
export const searchUsers: RequestHandler = async (req, res) => {
    const qValue: unknown = req.query.q;
    const q = typeof qValue === "string" ? qValue.trim() : "";

    if (Array.from(q).length < 1 || Array.from(q).length > 80) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid search query",
                fields: { q: "Search must contain 1-80 characters" },
            },
        });
        return;
    }

    const pagination = readPagination(req.query);
    if (!pagination) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }

    const { page, limit } = pagination;
    const pattern = new RegExp(escapeRegExp(q), "i");
    const filter = { $or: [{ username: pattern }, { fullName: pattern }] };
    const [total, users] = await Promise.all([
        userModel.countDocuments(filter),
        userModel
            .find(filter)
            .select("username fullName profileImage")
            .sort({ username: 1, _id: 1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
    ]);

    res.status(200).json({
        data: {
            users: users.map((user) => ({
                id: user._id.toString(),
                username: user.username,
                fullName: user.fullName,
                profileImage: user.profileImage ?? null,
            })),
        },
        meta: { page, limit, total, hasMore: page * limit < total },
    });
};
