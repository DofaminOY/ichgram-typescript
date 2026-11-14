import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./ResetPasswordPage.module.css";
/** Отображает экран восстановления пароля; данные API будут подключены на следующих этапах. */
export function ResetPasswordPage() {
    return <div className={styles.page}><FeatureNotice title="Reset password" description="Доставка листів не специфікована. Ніякого фальшивого успішного надсилання." /></div>;
}
