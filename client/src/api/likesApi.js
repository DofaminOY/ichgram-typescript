import { httpClient } from "./httpClient";

/** Выполняет запросы для лайков через защищённый API. */
export const likesApi = {
    /** Ставит лайк или удаляет его; сервер возвращает актуальный счётчик. */
    setLike(postId, shouldLike, token) {
        return httpClient(
            `/posts/${postId}/like`,
            { method: shouldLike ? "PUT" : "DELETE" },
            token,
        );
    },
};
