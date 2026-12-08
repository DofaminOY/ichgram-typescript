import { formatExactDateTime, formatRelativeTime } from "../../lib/formatRelativeTime";
import { Avatar } from "../ui/Avatar";
import styles from "./MessageList.module.css";

/** Отображает историю с разграничением входящих и исходящих сообщений. */
export function MessageList({ messages, currentUserId, currentUser, peer }) {
    if (!messages.length) return <p className={styles.empty}>No messages yet. Say hello!</p>;
    return (
        <ol className={styles.list} aria-label="Conversation messages">
            {messages.map((message) => {
                const own = message.senderId === currentUserId;
                const sender = own ? currentUser : peer;
                return (
                    <li key={message.id} className={own ? styles.own : styles.received}>
                        {sender && sender.id === message.senderId && (
                            <span className={styles.messageAvatar}>
                                <Avatar src={sender.profileImage} size={24} decorative />
                            </span>
                        )}
                        <span className={styles.bubble}>{message.text}</span>
                        <time
                            className={styles.time}
                            dateTime={message.createdAt}
                            title={formatExactDateTime(message.createdAt)}
                        >
                            {formatRelativeTime(message.createdAt)}
                        </time>
                    </li>
                );
            })}
        </ol>
    );
}
