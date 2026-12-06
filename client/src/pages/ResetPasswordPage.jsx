import { Link, useLocation } from "react-router";
import { ResetPasswordForm } from "../components/auth/ResetPasswordForm";
import { NewPasswordForm } from "../components/auth/NewPasswordForm";
import logo from "../assets/brand/ichgram-logo.webp";
import styles from "./ResetPasswordPage.module.css";

/** Общая оболочка двух экранов восстановления с шапкой из Figma. */
export function ResetPasswordPage({ newPassword = false }) {
    const { hash } = useLocation();
    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <Link to="/login" aria-label="ICHgram — back to login">
                    <img src={logo} alt="ICHgram" />
                </Link>
            </header>
            {newPassword ? <NewPasswordForm key={hash} /> : <ResetPasswordForm />}
        </div>
    );
}
