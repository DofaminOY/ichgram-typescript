import { httpClient } from "./httpClient";

/** Обращается к API просмотра, создания, изменения и удаления комментариев. */
export const commentsApi = {
    /** Получает страницу комментариев в хронологическом порядке. */
    getComments(postId, page, limit, token) {
        return httpClient(
            `/posts/${postId}/comments`,
            { method: "GET", params: { page, limit } },
            token,
        );
    },

    /** Отправляет текст от имени пользователя, указанного в JWT. */
    createComment(postId, text, token) {
        return httpClient(
            `/posts/${postId}/comments`,
            { method: "POST", data: { text } },
            token,
        );
    },

    /** Обновляет только текст комментария его автора. */
    editComment(postId, commentId, text, token) {
        return httpClient(
            `/posts/${postId}/comments/${commentId}`,
            { method: "PATCH", data: { text } },
            token,
        );
    },

    /** Удаляет собственный комментарий. */
    deleteComment(postId, commentId, token) {
        return httpClient(
            `/posts/${postId}/comments/${commentId}`,
            { method: "DELETE" },
            token,
        );
    },
};
