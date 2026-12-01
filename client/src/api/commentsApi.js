import { httpClient } from "./httpClient";

/** Обращается к API просмотра, создания, изменения и удаления комментариев. */
export const commentsApi = {
    /** Получает страницу комментариев в хронологическом порядке. */
    async getComments(postId, page, limit, token, cursor = null) {
        const { data, meta } = await httpClient(
            `/posts/${postId}/comments`,
            { method: "GET", params: { page, limit, ...(cursor ? { cursor } : {}) } },
            token,
            { includeMeta: true },
        );
        return { ...data, hasMore: Boolean(meta?.hasMore), nextCursor: meta?.nextCursor ?? null };
    },

    /** Отправляет текст от имени пользователя, указанного в JWT. */
    createComment(postId, text, token, replyToCommentId = null) {
        return httpClient(
            `/posts/${postId}/comments`,
            { method: "POST", data: { text, ...(replyToCommentId ? { replyToCommentId } : {}) } },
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
        return httpClient(`/posts/${postId}/comments/${commentId}`, { method: "DELETE" }, token);
    },
};
