import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./NotFoundPage.module.css";
/** Отображает страницу ошибки 404; данные API будут подключены на следующих этапах. */
export function NotFoundPage() {
    return (
        <div className={styles.page}>
            <FeatureNotice
                title="Oops! Page Not Found"
                description="This page does not exist. Check the URL."
            />
        </div>
    );
}
