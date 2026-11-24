import styles from "./FollowButton.module.css";

/** Передаёт действие подписки родительской странице, не дублируя API-запрос. */
export function FollowButton({ isFollowing, pending = false, onClick }) {
    return (
        <button
            className={isFollowing ? styles.following : styles.follow}
            type="button"
            disabled={pending}
            onClick={onClick}
            aria-pressed={isFollowing}
        >
            {pending ? "Updating..." : isFollowing ? "Following" : "Follow"}
        </button>
    );
}
