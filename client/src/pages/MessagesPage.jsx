import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./MessagesPage.module.css";
/** Отображает экран сообщений без работающего чата; данные API будут подключены на следующих этапах. */
export function MessagesPage() {
    return <div className={styles.page}><FeatureNotice title="Messages" description="Опціональний чат ще не реалізований. Надсилання зараз недоступне." /></div>;
}
