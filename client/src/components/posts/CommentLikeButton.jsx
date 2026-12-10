import { useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import styles from "./CommentList.module.css";

/** Не меняет рейтинг оптимистично: ждём подтверждения сервера. */
export function CommentLikeButton({ comment, onToggle, disabled }) {
    const pending = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    async function toggle() {
        if (pending.current || disabled || !onToggle) return;
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            await onToggle(comment.id, !comment.isLiked);
        } catch (cause) {
            setError(cause.message || "Could not update comment like.");
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }
    return (
        <span className={styles.commentReaction}>
            <button
                type="button"
                className={`${styles.commentLike} ${comment.isLiked ? styles.commentLiked : ""}`}
                disabled={disabled || busy || !onToggle}
                aria-pressed={Boolean(comment.isLiked)}
                aria-label={comment.isLiked ? "Unlike comment" : "Like comment"}
                onClick={toggle}
            >
                <Icon size={16} name={comment.isLiked ? "post-heart-filled" : "post-heart"} />
                <span>{comment.likesCount ?? 0}</span>
            </button>
            {error && (
                <span className={styles.feedback} role="alert">
                    {error}
                </span>
            )}
        </span>
    );
}
