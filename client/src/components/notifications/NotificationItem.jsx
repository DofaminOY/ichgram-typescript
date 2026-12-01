import { Avatar } from "../ui/Avatar";
import { formatRelativeTime, formatExactDateTime } from "../../lib/formatRelativeTime";
import styles from "./NotificationItem.module.css";

const actions = {
    like: "liked your photo.",
    comment: "commented on your photo.",
    reply: "replied to your comment.",
    follow: "started following you.",
};

/** Показывает автора события, реальное время и превью связанной публикации. */
export function NotificationItem({ item, now, onOpen, pending = false }) {
    const actor = item.actor;
    const actorPath = actor?.id ? `/profile/${actor.id}` : null;
    const postPath = item.postId ? `/posts/${item.postId}` : null;
    const target = item.type === "follow" ? actorPath : postPath || actorPath;
    const username = actor?.username || "Deleted user";
    return (
        <li className={`${styles.root} ${item.isRead ? "" : styles.unread}`}>
            <button
                className={styles.avatar}
                type="button"
                disabled={pending || !actorPath}
                aria-label={`Open profile of ${username}`}
                onClick={() => onOpen(item, actorPath)}
            >
                <Avatar src={actor?.profileImage} username={username} size={40} decorative />
            </button>
            <button
                className={styles.text}
                type="button"
                disabled={pending}
                onClick={() => onOpen(item, target)}
            >
                <strong>{username}</strong> {actions[item.type] || "interacted with your account."}{" "}
                <time
                    className={styles.time}
                    dateTime={item.createdAt}
                    title={formatExactDateTime(item.createdAt)}
                >
                    {formatRelativeTime(item.createdAt, now)}
                </time>
                {!item.isRead && <span className={styles.srOnly}> Unread</span>}
            </button>
            {item.postImage && postPath && (
                <button
                    type="button"
                    className={styles.preview}
                    disabled={pending}
                    aria-label="Open related post"
                    onClick={() => onOpen(item, postPath)}
                >
                    <img src={item.postImage} alt="" loading="lazy" decoding="async" />
                </button>
            )}
        </li>
    );
}
