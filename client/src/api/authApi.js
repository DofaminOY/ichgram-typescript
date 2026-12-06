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

    /** Восстанавливает JWT через HttpOnly cookie; active означает явное действие пользователя. */
    refresh(token, active = false, sessionId = null) {
        return httpClient(
            "/auth/refresh",
            {
                method: "POST",
                data: { active, sessionId },
                timeout: 10000,
                headers: { "X-Session-Request": "1" },
            },
            token,
            { retry: false },
        );
    },

    /** Отзывает серверную сессию и удаляет cookie. */
    logout() {
        return httpClient("/auth/logout", {
            method: "POST",
            timeout: 10000,
            headers: { "X-Session-Request": "1" },
        });
    },

    /** Запрашивает письмо без раскрытия существования аккаунта. */
    forgotPassword(identifier) {
        return httpClient("/auth/forgot-password", {
            method: "POST",
            data: { identifier },
            timeout: 15000,
        });
    },

    /** Передаёт одноразовый токен и новый пароль. */
    resetPassword(token, password) {
        return httpClient("/auth/reset-password", {
            method: "POST",
            data: { token, password },
            timeout: 15000,
        });
    },

    /** Получает текущего пользователя по проверяемому сервером Bearer JWT. */
    getMe(token) {
        return httpClient("/auth/me", { method: "GET" }, token);
    },
};
