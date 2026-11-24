import { useEffect, useRef } from "react";
import { PostCard } from "./PostCard";
import styles from "./PostDetailsDialog.module.css";

/** Открывает публикацию через существующую карточку с лайками и комментариями. */
export function PostDetailsDialog({ post, open, onClose, onPostUpdate, onPostDelete }) {
    const closeRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;

        const previousFocus = document.activeElement;
        closeRef.current?.focus();

        function handleEscape(event) {
            if (event.key === "Escape" && !document.querySelector("[data-post-child]")) onClose();
        }

        document.addEventListener("keydown", handleEscape);
        return () => {
            document.removeEventListener("keydown", handleEscape);
            previousFocus?.focus?.();
        };
    }, [open, onClose]);

    if (!open || !post) return null;

    /** Закрывает диалог после подтверждённого удаления публикации. */
    function deletePost(postId) {
        onPostDelete(postId);
        onClose();
    }

    return (
        <div
            className={styles.backdrop}
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <section
                className={styles.dialog}
                role="dialog"
                aria-modal="true"
                aria-label={`Post by @${post.author.username}`}
            >
                <button
                    ref={closeRef}
                    className={styles.close}
                    type="button"
                    onClick={onClose}
                    aria-label="Close post details"
                >
                    ×
                </button>
                <PostCard
                    key={post.id}
                    post={post}
                    detail
                    onNavigate={onClose}
                    onPostUpdate={onPostUpdate}
                    onPostDelete={deletePost}
                />
            </section>
        </div>
    );
}
