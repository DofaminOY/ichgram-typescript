import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./PostPage.module.css";
/** Отображает страницу отдельной публикации; данные API будут подключены на следующих этапах. */
export function PostPage() {
    return <div className={styles.page}><FeatureNotice title="Post details" description="The post details view will be available in a future update." /></div>;
}
