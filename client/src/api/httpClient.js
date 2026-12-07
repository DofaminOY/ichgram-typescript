import axios from "axios";

const apiBase = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";

const apiClient = axios.create({
    baseURL: apiBase,
    withCredentials: true,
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

let recoverSession = null;

/** Подключает единый механизм восстановления JWT без зависимости API от React. */
export function configureSessionRecovery(handler) {
    recoverSession = handler;
    return () => {
        if (recoverSession === handler) recoverSession = null;
    };
}

/** Выполняет запрос и повторяет его не более одного раза после отказа JWT. */
export async function httpClient(
    path,
    options = {},
    token,
    { includeMeta = false, retry = true } = {},
) {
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
        // Сервер отвергает INVALID_TOKEN до бизнес-операции; другие ошибки не повторяем.
        if (
            retry &&
            token &&
            status === 401 &&
            details?.code === "INVALID_TOKEN" &&
            recoverSession &&
            !path.startsWith("/auth/")
        ) {
            const renewed = await recoverSession(token);
            if (renewed && renewed !== token) {
                return httpClient(path, options, renewed, { includeMeta, retry: false });
            }
        }

        const failure = new ApiError(
            status,
            details?.code ?? "HTTP_ERROR",
            details?.message ?? (status ? "Request failed" : "Network error"),
            details?.fields ?? {},
        );
        // Retry-After относится к IP-лимиту, а не к существованию аккаунта.
        if (status === 429) {
            const retryAfter = Number(error.response?.headers?.["retry-after"]);
            if (Number.isSafeInteger(retryAfter) && retryAfter > 0) {
                failure.retryAfterSeconds = retryAfter;
            }
        }
        throw failure;
    }
}
