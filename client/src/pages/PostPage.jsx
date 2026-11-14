import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./PostPage.module.css";
/** Отображает страницу отдельной публикации; данные API будут подключены на следующих этапах. */
export function PostPage() {
    return <div className={styles.page}><FeatureNotice title="Post details" description="Окремий URL поста; модальний перегляд поверх попередньої сторінки — наступний етап." /></div>;
}
