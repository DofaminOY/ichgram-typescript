import { httpClient } from "./httpClient";

/** Получает только уведомления текущего пользователя с метаданными страницы. */
export const notificationsApi = {
    /** Лёгкий запрос для индикатора, без фотографий и списка событий. */
    getUnreadCount(token) {
        return httpClient("/notifications/unread-count", { timeout: 10000 }, token);
    },
    getList(page, token) {
        return httpClient(
            "/notifications",
            {
                method: "GET",
                params: { page, limit: 8, includePreviews: true },
            },
            token,
            { includeMeta: true },
        );
    },
    /** Помечает все события до серверной границы, включая незагруженные страницы. */
    markAllRead(before, token) {
        return httpClient(
            "/notifications/read-all",
            { method: "PATCH", data: { before }, timeout: 10000 },
            token,
        );
    },
    /** Сохраняет время первого прочтения на сервере. */
    markRead(id, token) {
        return httpClient(
            `/notifications/${encodeURIComponent(id)}/read`,
            { method: "PATCH", timeout: 10000 },
            token,
        );
    },
};
