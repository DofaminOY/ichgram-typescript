import { Icon } from "../ui/Icon";
import styles from "./NotificationNavIcon.module.css";

/** Исходное сердце не меняется; точка — независимый индикатор. */
export function NotificationNavIcon({ unread = false }) {
    return (
        <span className={styles.wrap} aria-hidden="true">
            <Icon name="heart" />
            {unread && <span className={styles.dot} data-notification-dot="true" />}
        </span>
    );
}
