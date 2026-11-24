import { Link } from "react-router";
import { Avatar } from "../ui/Avatar";
import styles from "./UserSearchResult.module.css";

/** Показывает безопасные данные профиля и отдельное действие удаления из истории. */
export function UserSearchResult({ user, onSelect, onRemove }) {
    return (
        <li className={styles.root}>
            <Link
                className={styles.profile}
                to={`/profile/${encodeURIComponent(user.id)}`}
                onClick={(event) => {
                    if (
                        event.button === 0 &&
                        !event.ctrlKey &&
                        !event.metaKey &&
                        !event.shiftKey &&
                        !event.altKey
                    )
                        onSelect(user);
                }}
            >
                <Avatar src={user.profileImage} username={user.username} size={38} decorative />
                <span className={styles.labels}>
                    <strong>{user.username}</strong>
                    {user.fullName && <span>{user.fullName}</span>}
                </span>
            </Link>
            {onRemove && (
                <button
                    type="button"
                    className={styles.remove}
                    aria-label={`Remove ${user.username} from recent searches`}
                    onClick={() => onRemove(user.id)}
                >
                    ×
                </button>
            )}
        </li>
    );
}
