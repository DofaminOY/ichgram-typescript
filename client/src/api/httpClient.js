import axios from "axios";

const apiBase = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";

const apiClient = axios.create({
    baseURL: apiBase,
});

/** Представляет ошибку HTTP-запроса в едином формате приложения. */
export class ApiError extends Error {
    /** Сохраняет HTTP-статус, код ошибки API и сообщение. */
    constructor(status, code, message) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
    }
}

/** Отправляет запрос через Axios и возвращает поле data из успешного ответа API. */
export async function httpClient(path, options = {}, token) {
    try {
        const response = await apiClient.request({
            url: path,
            ...options,
            headers: {
                ...options.headers,
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
        });

        return response.data.data;
    } catch (error) {
        if (!axios.isAxiosError(error)) {
            throw error;
        }

        const status = error.response?.status ?? 0;
        const details = error.response?.data?.error;
        throw new ApiError(
            status,
            details?.code ?? "HTTP_ERROR",
            details?.message ?? (status ? "Request failed" : "Network error"),
        );
    }
}
