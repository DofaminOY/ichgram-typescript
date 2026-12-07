import { Icon } from "../ui/Icon";
import styles from "./NotificationNavIcon.module.css";

/** Активное сердце и индикатор непрочитанного имеют независимые состояния. */
export function NotificationNavIcon({ active = false, unread = false }) {
    return (
        <span className={styles.wrap} aria-hidden="true">
            <Icon name={active ? "heart-filled" : "heart"} />
            {unread && !active && <span className={styles.dot} data-notification-dot="true" />}
        </span>
    );
}
