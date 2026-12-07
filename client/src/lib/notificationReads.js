import { notificationsApi } from "../api/notificationsApi";

// Незавершённые отметки сохраняются между открытиями панели, но не между аккаунтами.
const pendingReads = new Map();

/** Объединяет одинаковые незавершённые запросы чтения. */
function trackRead(accountId, id, send) {
    let reads = pendingReads.get(accountId);
    if (!reads) {
        reads = new Map();
        pendingReads.set(accountId, reads);
    }
    if (reads.has(id)) return reads.get(id);
    const request = Promise.resolve()
        .then(send)
        .finally(() => {
            reads.delete(id);
            if (reads.size === 0) pendingReads.delete(accountId);
        });
    reads.set(id, request);
    return request;
}

/** Не отправляет повторный PATCH для того же события. */
export function markReadOnce(accountId, id, token) {
    return trackRead(accountId, id, () => notificationsApi.markRead(id, token));
}

/** Общая очередь включает массовое чтение, чтобы точка не вернулась преждевременно. */
export function markAllReadOnce(accountId, before, token) {
    return trackRead(accountId, `all:${before}`, () => notificationsApi.markAllRead(before, token));
}

/** Дожидается сохранения прочтения предыдущего открытия перед новым GET. */
export function waitForReads(accountId) {
    return Promise.allSettled([...(pendingReads.get(accountId)?.values() ?? [])]);
}
