import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./LoginPage.module.css";
/** Отображает страницу входа; данные API будут подключены на следующих этапах. */
export function LoginPage() {
    return <div className={styles.page}><FeatureNotice title="Log in" description="Авторизація буде підключена до реального API на етапі auth." /></div>;
}
