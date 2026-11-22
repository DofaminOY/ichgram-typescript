import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./EditProfilePage.module.css";
/** Отображает страницу изменения профиля; данные API будут подключены на следующих этапах. */
export function EditProfilePage() {
    return <div className={styles.page}><FeatureNotice title="Edit profile" description="Profile editing will be available in a future update." /></div>;
}
