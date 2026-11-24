import { httpClient } from "./httpClient";

/** Ищет пользователей через общий HTTP-клиент с серверной пагинацией. */
export const searchApi = {
    searchUsers(query, token, { page = 1, limit = 20, signal } = {}) {
        return httpClient("/search/users", { params: { q: query, page, limit }, signal }, token, {
            includeMeta: true,
        });
    },
};
