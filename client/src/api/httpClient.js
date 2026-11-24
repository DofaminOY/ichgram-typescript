
import axios from "axios";

const apiBase = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";

const apiClient = axios.create({
    baseURL: apiBase,
});

export class ApiError extends Error {
    constructor(status, code, message, fields = {}) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
        this.fields = fields;
    }
}

export async function httpClient(path, options = {}, token, { includeMeta = false } = {}) {
    try {
        const response = await apiClient.request({
            url: path,
            ...options,
            headers: {
                ...options.headers,
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
        });

        if (includeMeta) {
            return {
                data: response.data.data,
                meta: response.data.meta ?? null,
            };
        }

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
            details?.fields ?? {},
        );
    }
}
