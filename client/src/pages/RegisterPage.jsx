import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./RegisterPage.module.css";
/** Отображает страницу регистрации; данные API будут подключены на следующих этапах. */
export function RegisterPage() {
    return <div className={styles.page}><FeatureNotice title="Sign up" description="Форма реєстрації та перевірка duplicate username/email будуть підключені на етапі auth." /></div>;
}
