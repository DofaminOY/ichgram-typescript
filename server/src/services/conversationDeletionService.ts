import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { messageModel } from "../models/messageModel.js";
import { deletedMessageReceiptModel } from "../models/deletedMessageReceiptModel.js";

export type DeleteScope = "me" | "everyone";
const tails = new Map<string, Promise<void>>();
const RECEIPT_LIFETIME = 24 * 60 * 60 * 1000;

/** Сериализует отправку и удаление одного диалога в текущем процессе. */
export async function withConversationLock<T>(
    left: string,
    right: string,
    action: () => Promise<T>,
): Promise<T> {
    const key = [left.toLowerCase(), right.toLowerCase()].sort().join(":");
    const previous = tails.get(key) ?? Promise.resolve();
    const result = previous.then(action);
    const tail = result.then(
        () => undefined,
        () => undefined,
    );
    tails.set(key, tail);
    try {
        return await result;
    } finally {
        if (tails.get(key) === tail) tails.delete(key);
    }
}

function receiptId(senderId: string, clientMessageId: string): string {
    return createHash("sha256")
        .update(`${senderId.toLowerCase()}:${clientMessageId}`)
        .digest("hex");
}

/** Поздний REST-повтор после удаления не восстанавливает старое сообщение. */
export async function wasMessageDeleted(
    senderId: string,
    clientMessageId: string,
): Promise<boolean> {
    return Boolean(
        await deletedMessageReceiptModel.exists({ _id: receiptId(senderId, clientMessageId) }),
    );
}

/** Удаляет содержимое, когда его скрыли оба участника. Пакеты ограничены по размеру. */
export async function purgeDeletedMessages(pair?: {
    owner: Types.ObjectId;
    peer: Types.ObjectId;
}): Promise<void> {
    const filter = pair
        ? {
              $or: [
                  { sender: pair.owner, recipient: pair.peer },
                  { sender: pair.peer, recipient: pair.owner },
              ],
              deletedFor: { $all: [pair.owner, pair.peer] },
          }
        : {
              $expr: {
                  $setIsSubset: [["$sender", "$recipient"], { $ifNull: ["$deletedFor", []] }],
              },
          };
    for (;;) {
        // Проверяем именно отправителя и получателя, а не только длину массива.
        const records = await messageModel
            .find(filter)
            .select("sender clientMessageId")
            .limit(200)
            .lean();
        if (records.length === 0) return;
        await deletedMessageReceiptModel.bulkWrite(
            records.map((record) => ({
                updateOne: {
                    filter: { _id: receiptId(record.sender.toString(), record.clientMessageId) },
                    update: {
                        $setOnInsert: { expiresAt: new Date(Date.now() + RECEIPT_LIFETIME) },
                    },
                    upsert: true,
                },
            })),
            { ordered: false },
        );
        await messageModel.deleteMany({ _id: { $in: records.map((record) => record._id) } });
    }
}

// Общая очередь очистки не даёт параллельным диалогам создавать одинаковые квитанции.
let purgeTail: Promise<void> = Promise.resolve();
export function scheduleDeletedMessagePurge(pair?: {
    owner: Types.ObjectId;
    peer: Types.ObjectId;
}): Promise<void> {
    const next = purgeTail.then(() => purgeDeletedMessages(pair));
    purgeTail = next.catch(() => undefined);
    return next;
}

/** Скрытие выполняется на сервере для всех старых страниц и не затрагивает новые записи. */
export async function deleteConversationHistory(
    ownerId: string,
    peerId: string,
    scope: DeleteScope,
): Promise<void> {
    await withConversationLock(ownerId, peerId, async () => {
        const owner = new Types.ObjectId(ownerId);
        const peer = new Types.ObjectId(peerId);
        await messageModel.updateMany(
            {
                $or: [
                    { sender: owner, recipient: peer },
                    { sender: peer, recipient: owner },
                ],
            },
            {
                $addToSet: {
                    deletedFor: { $each: scope === "everyone" ? [owner, peer] : [owner] },
                },
            },
            { timestamps: false },
        );
        // Если процесс прервётся после скрытия, очистка повторится при запуске сервера.
        await scheduleDeletedMessagePurge({ owner, peer });
    });
}
