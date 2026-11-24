import { ResetPasswordForm } from "../components/auth/ResetPasswordForm";
import styles from "./ResetPasswordPage.module.css";

/** Отображает страницу восстановления доступа по макету Figma. */
export function ResetPasswordPage() {
    return (
        <div className={styles.page}>
            <ResetPasswordForm />
        </div>
    );
}
