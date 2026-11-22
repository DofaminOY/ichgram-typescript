import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./ProfilePage.module.css";
/** Отображает профиль пользователя; данные API будут подключены на следующих этапах. */
export function ProfilePage() {
    return <div className={styles.page}><FeatureNotice title="Profile" description="User profiles will be available in a future update." /></div>;
}
