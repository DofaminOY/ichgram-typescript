import { httpClient } from "./httpClient";

/** Отправляет действия подписки только от текущего JWT-пользователя. */
export const followsApi = {
    follow(userId, token) {
        return httpClient(`/users/${userId}/follow`, { method: "PUT" }, token);
    },

    unfollow(userId, token) {
        return httpClient(`/users/${userId}/follow`, { method: "DELETE" }, token);
    },

    /** Получает страницу списка подписчиков или подписок с метаданными. */
    getConnections(userId, kind, page, token) {
        if (kind !== "followers" && kind !== "following")
            throw new Error("Invalid connection type");
        return httpClient(
            `/users/${userId}/${kind}`,
            { method: "GET", params: { page, limit: 20 } },
            token,
            { includeMeta: true },
        );
    },

    /** Оставлен для обратной совместимости со старым клиентом. */
    checkConnection() {
        return httpClient("/users");
    },
};
