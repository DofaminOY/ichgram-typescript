
import { Navigate } from "react-router";
import { LoginForm } from "../components/auth/LoginForm";
import { useAuth } from "../hooks/useAuth";
import styles from "./LoginPage.module.css";

/** Показывает форму входа гостю и перенаправляет авторизованного пользователя домой. */
export function LoginPage() {
    const { token } = useAuth();

    if (token) {
        return <Navigate to="/" replace />;
    }

    return (
        <div className={styles.page}>
            <LoginForm />
        </div>
    );
}
