import { httpClient } from "./httpClient";

/** Содержит запросы к API публикаций. */
export const postsApi = {
    /** Получает одну страницу общей ленты с правами текущего пользователя. */
    getFeed(page, limit, token) {
        return httpClient(
            "/posts",
            { method: "GET", params: { page, limit } },
            token,
        );
    },

    /** Загружает изображение и подпись как multipart/form-data с JWT. */
    createPost({ image, caption }, token) {
        const data = new FormData();
        data.append("image", image);
        data.append("caption", caption);

        return httpClient("/posts", { method: "POST", data }, token);
    },

    /** Удаляет только собственную публикацию после проверки авторства на сервере. */
    deletePost(postId, token) {
        return httpClient(`/posts/${postId}`, { method: "DELETE" }, token);
    },
};
