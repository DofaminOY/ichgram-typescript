import { httpClient } from "./httpClient";
import { searchApi } from "./searchApi";

/** Читает список диалогов текущего пользователя. */
export const messagesApi = {
    deleteConversation: (userId, scope, token) =>
        httpClient(
            `/messages/${encodeURIComponent(userId)}`,
            {
                method: "DELETE",
                data: { scope },
            },
            token,
        ),
    getUnreadCount: (token) => httpClient("/messages/unread-count", {}, token),
    markRead: (userId, throughMessageId, token) =>
        httpClient(
            `/messages/${encodeURIComponent(userId)}/read`,
            {
                method: "PUT",
                data: { throughMessageId },
            },
            token,
        ),
    getConversations: (page = 1, limit = 20, token) =>
        httpClient(`/messages/conversations?page=${page}&limit=${limit}`, {}, token),
    /** Загружает историю с конкретным пользователем, начиная с новых сообщений. */
    getHistory: (userId, page = 1, limit = 30, token) =>
        httpClient(
            `/messages/${encodeURIComponent(userId)}?page=${page}&limit=${limit}`,
            {},
            token,
        ),
    /** Резервный HTTP-способ отправки при отсутствии соединения Socket.io. */
    send: (userId, text, clientMessageId, token) =>
        httpClient(
            `/messages/${encodeURIComponent(userId)}`,
            {
                method: "POST",
                data: { text, clientMessageId },
            },
            token,
        ),
    /** Ищет контакты, не раскрывая приватные поля пользователей. */
    searchUsers: (query, token) =>
        searchApi.searchUsers(query, token, { limit: 10 }).then(({ data }) => data),
};
