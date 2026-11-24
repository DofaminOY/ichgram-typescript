import { httpClient } from "./httpClient";

/** Собирает запросы профиля поверх существующего API без изменения DTO. */
export const usersApi = {
    /** Получает профиль, статистику и состояние подписки текущего зрителя. */
    getProfile(userId, token) {
        return httpClient(`/users/${userId}`, { method: "GET" }, token);
    },

    /** Получает посты пользователя вместе с серверной пагинацией. */
    getPosts(userId, page, limit, token) {
        return httpClient(
            `/users/${userId}/posts`,
            { method: "GET", params: { page, limit } },
            token,
            { includeMeta: true },
        );
    },

    /** Сохраняет профиль, отправляя файл только при явном выборе фото. */
    updateProfile({ username, website, bio, image }, token) {
        const data = new FormData();
        data.append("username", username);
        data.append("website", website);
        data.append("bio", bio);
        if (image) data.append("profile_image", image);
        return httpClient("/users/me", { method: "PATCH", data }, token);
    },

    /** Оставлен для обратной совместимости со старым клиентом. */
    checkConnection() {
        return httpClient("/users/me");
    },
};
