import type { RequestHandler } from "express";
import { Types } from "mongoose";
import type { Server } from "socket.io";
import { messageModel } from "../models/messageModel.js";
import { userModel } from "../models/userModel.js";
import { sendPrivateMessage, serializeMessage } from "../services/messageService.js";
import { deleteConversationHistory } from "../services/conversationDeletionService.js";

const ID = /^[a-f\d]{24}$/i;

/** Принимает страницу и лимит не более 50. */
function pagination(query: Record<string, unknown>): { page: number; limit: number } | null {
    function integer(value: unknown, fallback: number): number | null {
        if (value === undefined) return fallback;
        if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
        const parsed = Number(value);
        return Number.isSafeInteger(parsed) && parsed <= 100000 ? parsed : null;
    }
    const page = integer(query.page, 1);
    const limit = integer(query.limit, 20);
    return page && limit && limit <= 50 ? { page, limit } : null;
}

/** Проверяет, что JWT относится к существующему пользователю. */
async function ownerId(res: Parameters<RequestHandler>[1]): Promise<string | null> {
    const userId: unknown = res.locals.userId;
    if (
        typeof userId !== "string" ||
        !ID.test(userId) ||
        !(await userModel.exists({ _id: userId }))
    ) {
        res.status(401).json({
            error: { code: "UNAUTHORIZED", message: "Authorization is required" },
        });
        return null;
    }
    return userId;
}

/** Выдаёт список собеседников с последним сообщением, только для текущего пользователя. */
export const listConversations: RequestHandler = async (req, res) => {
    const userId = await ownerId(res);
    if (!userId) return;
    const range = pagination(req.query);
    if (!range) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }
    const me = new Types.ObjectId(userId);
    type Aggregated = {
        count: { total: number }[];
        rows: {
            _id: Types.ObjectId;
            lastMessage: {
                _id: Types.ObjectId;
                sender: Types.ObjectId;
                recipient: Types.ObjectId;
                text: string;
                clientMessageId: string;
                createdAt: Date;
            };
        }[];
    };
    const [result] = await messageModel.aggregate<Aggregated>([
        { $match: { $or: [{ sender: me }, { recipient: me }], deletedFor: { $ne: me } } },
        { $sort: { createdAt: -1, _id: -1 } },
        {
            $addFields: {
                otherUser: { $cond: [{ $eq: ["$sender", me] }, "$recipient", "$sender"] },
            },
        },
        { $group: { _id: "$otherUser", lastMessage: { $first: "$$ROOT" } } },
        { $sort: { "lastMessage.createdAt": -1, "lastMessage._id": -1 } },
        {
            $facet: {
                count: [{ $count: "total" }],
                rows: [{ $skip: (range.page - 1) * range.limit }, { $limit: range.limit }],
            },
        },
    ]);
    const rows = result?.rows ?? [];
    const users = await userModel
        .find({ _id: { $in: rows.map((row) => row._id) } })
        .select("username fullName profileImage")
        .lean();
    const byId = new Map(users.map((user) => [user._id.toString(), user]));
    const conversations = rows.flatMap((row) => {
        const user = byId.get(row._id.toString());
        if (!user) return [];
        return [
            {
                user: {
                    id: user._id.toString(),
                    username: user.username,
                    fullName: user.fullName,
                    profileImage: user.profileImage ?? null,
                },
                lastMessage: serializeMessage(row.lastMessage),
            },
        ];
    });
    const total = result?.count[0]?.total ?? 0;
    res.status(200).json({
        data: { conversations },
        meta: { ...range, total, hasMore: range.page * range.limit < total },
    });
};

/** Возвращает только историю между владельцем JWT и выбранным пользователем. */
export const listMessages: RequestHandler = async (req, res) => {
    const userId = await ownerId(res);
    if (!userId) return;
    const peerId = req.params.userId;
    if (typeof peerId !== "string" || !ID.test(peerId) || peerId === userId) {
        res.status(400).json({
            error: { code: "INVALID_RECIPIENT", message: "Invalid recipient ID" },
        });
        return;
    }
    const range = pagination(req.query);
    if (!range) {
        res.status(400).json({
            error: { code: "INVALID_PAGINATION", message: "Invalid page or limit" },
        });
        return;
    }
    const peer = await userModel.findById(peerId).select("username fullName profileImage").lean();
    if (!peer) {
        res.status(404).json({ error: { code: "USER_NOT_FOUND", message: "User not found" } });
        return;
    }
    const filter = {
        deletedFor: { $ne: new Types.ObjectId(userId) },
        $or: [
            { sender: userId, recipient: peerId },
            { sender: peerId, recipient: userId },
        ],
    };
    const [total, records] = await Promise.all([
        messageModel.countDocuments(filter),
        messageModel
            .find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((range.page - 1) * range.limit)
            .limit(range.limit)
            .lean(),
    ]);
    res.status(200).json({
        data: {
            user: {
                id: peer._id.toString(),
                username: peer.username,
                fullName: peer.fullName,
                profileImage: peer.profileImage ?? null,
            },
            messages: records.reverse().map(serializeMessage),
        },
        meta: { ...range, total, hasMore: range.page * range.limit < total },
    });
};

/** REST-резерв для отправки: сохраняет сообщение и оповещает активные сокеты. */
export const createMessage: RequestHandler = async (req, res) => {
    const userId = await ownerId(res);
    if (!userId) return;
    const recipientId = req.params.userId;
    // Получатель определяется URL, а не произвольным идентификатором из body.
    const body: unknown = req.body;
    if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).some((key) => !["text", "clientMessageId"].includes(key))
    ) {
        res.status(400).json({
            error: { code: "VALIDATION_ERROR", message: "Unexpected message fields" },
        });
        return;
    }
    const fields = body as Record<string, unknown>;
    const input = { recipientId, text: fields.text, clientMessageId: fields.clientMessageId };
    const result = await sendPrivateMessage(userId, input);
    if (!result.ok) {
        res.status(result.status).json({ error: { code: result.code, message: result.message } });
        return;
    }
    const io = req.app.get("socketIo") as Server | undefined;
    if (result.isNew && io) {
        io.to(`user:${userId}`)
            .to(`user:${result.message.recipientId}`)
            .emit("receiveMessage", result.message);
    }
    res.status(result.isNew ? 201 : 200).json({ data: { message: result.message } });
};

/** Считает все новые входящие сообщения, а не количество диалогов. */
export const getUnreadMessageCount: RequestHandler = async (_req, res) => {
    const userId = await ownerId(res);
    if (!userId) return;
    // Старые документы без readAt считаем прочитанными: их историю чтения восстановить нельзя.
    const count = await messageModel.countDocuments({
        recipient: userId,
        deletedFor: { $ne: new Types.ObjectId(userId) },
        readAt: { $eq: null, $exists: true },
    });
    res.status(200).json({ data: { count } });
};

/** Отмечает входящие в одном диалоге до последнего реально загруженного сообщения. */
export const markMessagesRead: RequestHandler = async (req, res) => {
    const userId = await ownerId(res);
    if (!userId) return;
    const peerId = req.params.userId;
    const body: unknown = req.body;
    if (
        typeof peerId !== "string" ||
        !ID.test(peerId) ||
        peerId === userId ||
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        !("throughMessageId" in body) ||
        typeof body.throughMessageId !== "string" ||
        !ID.test(body.throughMessageId)
    ) {
        res.status(400).json({
            error: { code: "VALIDATION_ERROR", message: "Invalid read boundary" },
        });
        return;
    }
    const boundary = await messageModel
        .findOne({
            _id: body.throughMessageId,
            sender: peerId,
            recipient: userId,
            deletedFor: { $ne: new Types.ObjectId(userId) },
        })
        .select("createdAt")
        .lean();
    if (!boundary) {
        res.status(404).json({
            error: { code: "MESSAGE_NOT_FOUND", message: "Message not found" },
        });
        return;
    }
    const result = await messageModel.updateMany(
        {
            sender: peerId,
            recipient: userId,
            deletedFor: { $ne: new Types.ObjectId(userId) },
            readAt: { $eq: null, $exists: true },
            $or: [
                { createdAt: { $lt: boundary.createdAt } },
                { createdAt: boundary.createdAt, _id: { $lte: boundary._id } },
            ],
        },
        { $set: { readAt: new Date() } },
        { timestamps: false },
    );
    // Обновление идемпотентно; собственные исходящие и чужие диалоги не затрагиваются.
    if (result.modifiedCount > 0) {
        const io = req.app.get("socketIo") as Server | undefined;
        io?.to(`user:${userId}`).emit("messagesRead");
    }
    res.status(200).json({ data: { marked: result.modifiedCount } });
};

/** Удаляет переписку только между текущим пользователем и указанным собеседником. */
export const deleteConversation: RequestHandler = async (req, res) => {
    const userId = await ownerId(res);
    if (!userId) return;
    const peerId = req.params.userId;
    const body: unknown = req.body;
    if (
        typeof peerId !== "string" ||
        !ID.test(peerId) ||
        peerId.toLowerCase() === userId.toLowerCase() ||
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        !("scope" in body) ||
        (body.scope !== "me" && body.scope !== "everyone")
    ) {
        res.status(400).json({
            error: { code: "VALIDATION_ERROR", message: "Invalid conversation or deletion scope" },
        });
        return;
    }
    const peer = peerId.toLowerCase();
    await deleteConversationHistory(userId, peer, body.scope);
    const io = req.app.get("socketIo") as Server | undefined;
    // Не оповещаем другого участника о приватном удалении только у себя.
    io?.to(`user:${userId}`).emit("conversationDeleted", { peerId: peer });
    io?.to(`user:${userId}`).emit("messagesRead");
    if (body.scope === "everyone") {
        io?.to(`user:${peer}`).emit("conversationDeleted", { peerId: userId });
        io?.to(`user:${peer}`).emit("messagesRead");
    }
    res.status(200).json({ data: { deleted: true } });
};
