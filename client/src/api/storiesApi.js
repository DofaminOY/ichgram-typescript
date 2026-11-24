import { httpClient } from "./httpClient";

/** Использует действующий JWT и единый механизм обработки ошибок. */
export const storiesApi = {
    list(token, authorId, signal) {
        return httpClient(
            "/stories",
            { method: "GET", params: authorId ? { authorId } : {}, signal },
            token,
        );
    },
    create(image, token) {
        const data = new FormData();
        data.append("image", image);
        return httpClient("/stories", { method: "POST", data }, token);
    },
    get(id, token, signal) {
        return httpClient(`/stories/${id}`, { method: "GET", signal }, token);
    },
    view(id, token) {
        return httpClient(`/stories/${id}/view`, { method: "PUT" }, token);
    },
    remove(id, token) {
        return httpClient(`/stories/${id}`, { method: "DELETE" }, token);
    },
};
