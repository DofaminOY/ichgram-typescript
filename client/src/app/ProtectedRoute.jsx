import { Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "../hooks/useAuth";
// Защиту маршрута включим после реализации входа через сервер.
/** Резервирует проверку доступа к закрытым страницам; реальная авторизация ещё не подключена. */
export function ProtectedRoute() {
    const { token } = useAuth();
    const location = useLocation();
    if (!token)
        return <Navigate to="/login" state={{ from: location }} replace />;
    return <Outlet />;
}
