import { Icon } from "../ui/Icon";
import styles from "./MessageNavIcon.module.css";

/** Общий компактный индикатор для Sidebar и нижней навигации. */
export function MessageNavIcon({ name, count = 0 }) {
    const unread = Number.isSafeInteger(count) && count > 0;
    return (
        <span className={styles.wrap} aria-hidden="true">
            <Icon name={name} />
            {unread && (
                <span
                    className={`${styles.badge}${count > 99 ? ` ${styles.wide}` : ""}`}
                    data-unread-badge="true"
                >
                    {count > 99 ? "99+" : count}
                </span>
            )}
        </span>
    );
}
