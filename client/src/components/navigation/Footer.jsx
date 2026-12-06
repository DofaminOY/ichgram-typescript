import { Link } from "react-router";
import styles from "./Footer.module.css";

/** Отображает навигацию под содержимым страницы и открывает общие панели. */
export function Footer({ onNavigate, onSearch, onNotifications, onCreate }) {
    return (
        <footer className={styles.footer}>
            <nav className={styles.nav} aria-label="Footer navigation">
                <Link to="/" onClick={onNavigate}>
                    Home
                </Link>
                <button type="button" onClick={onSearch}>
                    Search
                </button>
                <Link to="/explore" onClick={onNavigate}>
                    Explore
                </Link>
                <Link to="/messages" onClick={onNavigate}>
                    Messages
                </Link>
                <button type="button" onClick={onNotifications}>
                    Notifications
                </button>
                <button type="button" onClick={onCreate}>
                    Create
                </button>
            </nav>
            <p className={styles.copyright}>© 2024 ICHgram</p>
        </footer>
    );
}
