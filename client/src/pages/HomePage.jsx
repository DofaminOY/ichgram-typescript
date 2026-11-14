import { FeatureNotice } from "../components/ui/FeatureNotice";
import styles from "./HomePage.module.css";
/** Отображает главную страницу с лентой; данные API будут подключены на следующих этапах. */
export function HomePage() {
    return <div className={styles.page}><FeatureNotice title="Home" description="Майбутній двоколонковий feed. Публікації з MongoDB, без фіктивних постів." /></div>;
}
