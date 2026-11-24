import { Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "../hooks/useAuth";
/** Проверяет доступ после завершения восстановления сессии в AuthProvider. */
export function ProtectedRoute() {
    const { token } = useAuth();
    const location = useLocation();
    if (!token)
        return <Navigate to="/login" state={{ from: location }} replace />;
    return <Outlet />;
}
