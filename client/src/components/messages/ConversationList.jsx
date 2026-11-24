import { formatExactDateTime, formatRelativeTime } from "../../lib/formatRelativeTime";
import styles from "./ConversationList.module.css";

/** Отображает список диалогов и позволяет выбрать собеседника. */
export function ConversationList({ conversations, selectedUserId, currentUserId, onSelect }) {
    if (!conversations.length) {
        return (
            <p className={styles.empty}>
                No conversations yet. Search for someone to start chatting.
            </p>
        );
    }
    return (
        <ul className={styles.list}>
            {conversations.map(({ user, lastMessage }) => (
                <li key={user.id}>
                    <button
                        type="button"
                        onClick={() => onSelect(user.id)}
                        className={`${styles.item} ${user.id === selectedUserId ? styles.selected : ""}`}
                    >
                        {user.profileImage ? (
                            <img className={styles.avatar} src={user.profileImage} alt="" />
                        ) : (
                            <span className={styles.avatarFallback}>
                                {user.username.charAt(0).toUpperCase()}
                            </span>
                        )}
                        <span className={styles.info}>
                            <span className={styles.user}>{user.username}</span>
                            <span className={styles.preview}>
                                {lastMessage.senderId === currentUserId ? "You: " : ""}
                                {lastMessage.text}
                            </span>
                        </span>
                        <time
                            className={styles.time}
                            dateTime={lastMessage.createdAt}
                            title={formatExactDateTime(lastMessage.createdAt)}
                        >
                            {formatRelativeTime(lastMessage.createdAt)}
                        </time>
                    </button>
                </li>
            ))}
        </ul>
    );
}
