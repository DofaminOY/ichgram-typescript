import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./ExplorePage.module.css";
/** Отображает страницу обзора публикаций; данные API будут подключены на следующих этапах. */
export function ExplorePage() {
    return <div className={styles.page}><FeatureNotice title="Explore" description="Майбутня мозаїка з трьома колонками і випадковими публікаціями з API." /></div>;
}
