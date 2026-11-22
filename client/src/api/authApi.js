
import { httpClient } from "./httpClient";

/** Содержит запросы к серверному API регистрации и авторизации. */
export const authApi = {
    /** Регистрирует пользователя и получает его публичные данные вместе с JWT. */
    register({ email, username, fullName, password }) {
        return httpClient("/auth/register", {
            method: "POST",
            data: { email, username, fullName, password },
        });
    },

    /** Выполняет вход по email или username и паролю. */
    login({ identifier, password }) {
        return httpClient("/auth/login", {
            method: "POST",
            data: { identifier, password },
        });
    },

    /** Получает текущего пользователя по проверяемому сервером Bearer JWT. */
    getMe(token) {
        return httpClient("/auth/me", { method: "GET" }, token);
    },
};
