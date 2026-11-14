import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./ProfilePage.module.css";
/** Отображает профиль пользователя; данные API будут подключены на следующих этапах. */
export function ProfilePage() {
    return <div className={styles.page}><FeatureNotice title="Profile" description="Одна сторінка для власного та чужого профілю з різними дозволеними діями." /></div>;
}
