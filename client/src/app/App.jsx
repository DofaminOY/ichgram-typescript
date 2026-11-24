import { AppRouter } from "./AppRouter";
import { AuthProvider } from "./AuthProvider";
import styles from "./App.module.css";
// Корневой компонент не содержит бизнес-логику отдельных страниц.
/** Собирает корневой компонент приложения: провайдер авторизации и маршрутизатор. */
export function App() {
    return (
        <div className={styles.app}>
            <AuthProvider>
                <AppRouter />
            </AuthProvider>
        </div>
    );
}
