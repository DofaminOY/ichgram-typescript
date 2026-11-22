import { Link, Navigate } from "react-router";
import { RegisterForm } from "../components/auth/RegisterForm";
import { useAuth } from "../hooks/useAuth";
import styles from "./RegisterPage.module.css";

/** Показывает регистрацию гостю и отправляет вошедшего пользователя на главную. */
export function RegisterPage() {
    const { token } = useAuth();

    if (token) {
        return <Navigate to="/" replace />;
    }

    return (
        <div className={styles.page}>
            <RegisterForm />

            <div className={styles.loginBox}>
                Have an account? <Link to="/login">Log in</Link>
            </div>
        </div>
    );
}
