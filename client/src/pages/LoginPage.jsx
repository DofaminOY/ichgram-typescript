
import { Link, Navigate } from "react-router";
import { LoginForm } from "../components/auth/LoginForm";
import { useAuth } from "../hooks/useAuth";
import authPhones from "../assets/images/auth-phones.webp";
import styles from "./LoginPage.module.css";

/** Показывает форму входа гостю и перенаправляет авторизованного пользователя домой. */
export function LoginPage() {
    const { token } = useAuth();

    if (token) {
        return <Navigate to="/" replace />;
    }

    return (
        <div className={styles.page}>
            <div className={styles.phones} aria-hidden="true">
                <img src={authPhones} alt="" />
            </div>
            <div className={styles.column}>
                <LoginForm />
                <div className={styles.signupBox}>
                    Don&apos;t have an account? <Link to="/register">Sign up</Link>
                </div>
            </div>
        </div>
    );
}
