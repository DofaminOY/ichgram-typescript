import { createContext, useMemo, useState } from "react";
export const AuthContext = createContext(null);
// Токен временно хранится только в памяти, без localStorage.
/** Хранит пользователя и JWT в памяти текущей вкладки и передаёт их компонентам. */
export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(null);
    /** Создаёт и обновляет контекст с данными текущей сессии. */
    const value = useMemo(() => ({
        user, token,
        /** Сохраняет авторизованного пользователя и токен в памяти. */
        setSession(nextUser, nextToken) { setUser(nextUser); setToken(nextToken); },
        /** Очищает локальную сессию при выходе. */
        clearSession() { setUser(null); setToken(null); },
    }), [user, token]);
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
