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

    /** Сохраняет профиль; замена и удаление фото передаются явно. */
    updateProfile({ username, fullName, website, bio, image, removePhoto }, token) {
        const data = new FormData();
        data.append("username", username);
        if (fullName !== undefined) data.append("fullName", fullName);
        data.append("website", website);
        data.append("bio", bio);
        if (removePhoto) data.append("remove_profile_image", "true");
        if (image) data.append("profile_image", image);
        return httpClient("/users/me", { method: "PATCH", data }, token);
    },

    /** Оставлен для обратной совместимости со старым клиентом. */
    checkConnection() {
        return httpClient("/users/me");
    },
};
