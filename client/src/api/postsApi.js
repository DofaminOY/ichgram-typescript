import { httpClient } from "./httpClient";

/** Содержит запросы к API публикаций. */
export const postsApi = {
    /** Получает случайные публикации Explore с серверными метаданными. */
    getExplore(limit, exclude = [], token) {
        if (exclude.length > 100) {
            throw new Error("Explore exclude limit exceeded");
        }

        const params = { limit };
        if (exclude.length > 0) params.exclude = exclude.join(",");

        return httpClient(
            "/posts/explore",
            { method: "GET", params },
            token,
            { includeMeta: true },
        );
    },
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

    /** Получает отдельную публикацию по постоянной ссылке. */
    getPost(postId, token) {
        return httpClient(`/posts/${postId}`, { method: "GET" }, token);
    },

    /** Изменяет подпись и при необходимости фотографию своего поста. */
    editPost(postId, { image, caption }, token) {
        const data = new FormData();
        data.append("caption", caption);
        if (image) data.append("image", image);
        return httpClient(`/posts/${postId}`, { method: "PATCH", data }, token);
    },

    /** Удаляет только собственную публикацию после проверки авторства на сервере. */
    deletePost(postId, token) {
        return httpClient(`/posts/${postId}`, { method: "DELETE" }, token);
    },
};
