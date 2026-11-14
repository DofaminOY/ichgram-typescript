import { useContext } from "react";
import { AuthContext } from "../app/AuthProvider";
/** Возвращает контекст авторизации; требует расположения внутри AuthProvider. */
export function useAuth() {
    const value = useContext(AuthContext);
    if (!value)
        throw new Error("useAuth must be used inside AuthProvider");
    return value;
}
