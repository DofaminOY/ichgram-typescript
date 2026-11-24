import { Outlet } from "react-router";
import styles from "./AuthLayout.module.css";
/** Отображает общий макет страниц входа и регистрации. */
export function AuthLayout() {
    return (
        <main className={styles.root}>
            <Outlet />
        </main>
    );
}
