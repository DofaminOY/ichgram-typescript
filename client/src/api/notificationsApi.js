import { httpClient } from "./httpClient";

/** Получает только уведомления текущего пользователя с метаданными страницы. */
export const notificationsApi = {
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
    /** Сохраняет время первого прочтения на сервере. */
    markRead(id, token) {
        return httpClient(
            `/notifications/${encodeURIComponent(id)}/read`,
            { method: "PATCH" },
            token,
        );
    },
};
