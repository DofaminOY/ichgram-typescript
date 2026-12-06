import { messageModel } from "../models/messageModel.js";
import { userModel } from "../models/userModel.js";
import { wasMessageDeleted, withConversationLock } from "./conversationDeletionService.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const CLIENT_ID = /^[a-zA-Z\d_-]{8,80}$/;

export type PublicMessage = {
    id: string;
    senderId: string;
    recipientId: string;
    text: string;
    clientMessageId: string;
    createdAt: Date;
};

type MessageDocument = {
    _id: { toString(): string };
    sender: { toString(): string };
    recipient: { toString(): string };
    text: string;
    clientMessageId: string;
    createdAt: Date;
};

type MessageError = {
    ok: false;
    status: 400 | 401 | 404 | 409;
    code: string;
    message: string;
};

type MessageSuccess = { ok: true; message: PublicMessage; isNew: boolean };
export type MessageResult = MessageError | MessageSuccess;

/** Возвращает безопасную форму сообщения без внутренних полей Mongoose. */
export function serializeMessage(record: MessageDocument): PublicMessage {
    return {
        id: record._id.toString(),
        senderId: record.sender.toString(),
        recipientId: record.recipient.toString(),
        text: record.text,
        clientMessageId: record.clientMessageId,
        createdAt: record.createdAt,
    };
}

/** Проверяет текст, получателя и идентификатор доставки. */
export function validateMessagePayload(
    input: unknown,
): { recipientId: string; text: string; clientMessageId: string } | MessageError {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        return {
            ok: false,
            status: 400,
            code: "VALIDATION_ERROR",
            message: "Message data is required",
        };
    }
    const payload = input as Record<string, unknown>;
    if (
        Object.keys(payload).some(
            (key) => !["recipientId", "text", "clientMessageId"].includes(key),
        )
    ) {
        return {
            ok: false,
            status: 400,
            code: "VALIDATION_ERROR",
            message: "Unexpected message fields",
        };
    }
    const recipientId = payload.recipientId;
    const text = payload.text;
    const clientMessageId = payload.clientMessageId;
    if (typeof recipientId !== "string" || !OBJECT_ID.test(recipientId)) {
        return {
            ok: false,
            status: 400,
            code: "INVALID_RECIPIENT",
            message: "Invalid recipient ID",
        };
    }
    if (typeof text !== "string" || !text.trim() || Array.from(text.trim()).length > 2000) {
        return {
            ok: false,
            status: 400,
            code: "INVALID_MESSAGE",
            message: "Message must contain 1–2000 characters",
        };
    }
    if (typeof clientMessageId !== "string" || !CLIENT_ID.test(clientMessageId)) {
        return {
            ok: false,
            status: 400,
            code: "INVALID_CLIENT_MESSAGE_ID",
            message: "Invalid message identifier",
        };
    }
    return { recipientId, text: text.trim(), clientMessageId };
}

/** Сохраняет сообщение один раз, даже при повторной отправке с тем же ID. */
export async function sendPrivateMessage(senderId: string, input: unknown): Promise<MessageResult> {
    const checked = validateMessagePayload(input);
    if ("ok" in checked) return checked;
    const { text, clientMessageId } = checked;
    const recipientId = checked.recipientId.toLowerCase();
    senderId = senderId.toLowerCase();
    if (!OBJECT_ID.test(senderId)) {
        return {
            ok: false,
            status: 401,
            code: "UNAUTHORIZED",
            message: "Authorization is required",
        };
    }
    if (senderId === recipientId) {
        return {
            ok: false,
            status: 400,
            code: "INVALID_RECIPIENT",
            message: "You cannot message yourself",
        };
    }
    const [senderExists, recipientExists] = await Promise.all([
        userModel.exists({ _id: senderId }),
        userModel.exists({ _id: recipientId }),
    ]);
    if (!senderExists) {
        return {
            ok: false,
            status: 401,
            code: "UNAUTHORIZED",
            message: "Account is no longer available",
        };
    }
    if (!recipientExists) {
        return { ok: false, status: 404, code: "USER_NOT_FOUND", message: "Recipient not found" };
    }

    return withConversationLock<MessageResult>(senderId, recipientId, async () => {
        /** Повторный запрос возвращает прежнее сообщение, но не разрешает менять его содержание. */
        async function getExisting(): Promise<MessageResult | null> {
            const existing = await messageModel.findOne({ sender: senderId, clientMessageId });
            if (!existing) return null;
            if (existing.recipient.toString() !== recipientId || existing.text !== text) {
                return {
                    ok: false,
                    status: 409,
                    code: "MESSAGE_ID_CONFLICT",
                    message: "Message identifier is already used",
                };
            }
            if (existing.deletedFor?.some((id) => id.toString() === senderId)) {
                return {
                    ok: false,
                    status: 409,
                    code: "MESSAGE_DELETED",
                    message: "Message was deleted",
                };
            }
            return { ok: true, message: serializeMessage(existing), isNew: false };
        }

        const existing = await getExisting();
        if (existing) return existing;
        if (await wasMessageDeleted(senderId, clientMessageId)) {
            return {
                ok: false,
                status: 409,
                code: "MESSAGE_DELETED",
                message: "Message was deleted",
            };
        }
        try {
            const created = await messageModel.create({
                sender: senderId,
                recipient: recipientId,
                text,
                clientMessageId,
                readAt: null,
            });
            return { ok: true, message: serializeMessage(created), isNew: true };
        } catch (error: unknown) {
            // При гонке двух отправок уникальный индекс выбирает одну запись.
            if (error && typeof error === "object" && "code" in error && error.code === 11000) {
                const raced = await getExisting();
                if (raced) return raced;
            }
            throw error;
        }
    });
}
