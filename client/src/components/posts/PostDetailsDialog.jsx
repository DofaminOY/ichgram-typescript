import { useEffect, useRef } from "react";
import { PostCard } from "./PostCard";
import styles from "./PostDetailsDialog.module.css";

/** Открывает публикацию через существующую карточку с лайками и комментариями. */
export function PostDetailsDialog({ post, open, onClose, onPostUpdate, onPostDelete, focusCommentId, focusComposer, historyModal = false }) {
    const closeRef = useRef(null);
    const dialogRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;

        const previousFocus = document.activeElement;
        closeRef.current?.focus();

        function handleEscape(event) {
            if (document.querySelector("[data-post-child]")) return;
            if (event.key === "Escape") onClose();
            if (historyModal && event.key === "Tab") {
                const items = [...(dialogRef.current?.querySelectorAll(
                    'button:not([disabled]), a[href], textarea:not([disabled]), input:not([disabled]), [tabindex="0"]',
                ) ?? [])].filter((item) => item.getClientRects().length > 0);
                const first = items[0];
                const last = items.at(-1);
                if (!first) return;
                if (!dialogRef.current.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
                    event.preventDefault();
                    (event.shiftKey ? last : first).focus();
                }
            }
        }

        document.addEventListener("keydown", handleEscape);
        return () => {
            document.removeEventListener("keydown", handleEscape);
            previousFocus?.focus?.();
        };
    }, [open, onClose, historyModal]);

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
                ref={dialogRef}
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
                    focusCommentId={focusCommentId}
                    focusComposer={focusComposer}
                    onNavigate={historyModal ? undefined : onClose}
                    onPostUpdate={onPostUpdate}
                    onPostDelete={deletePost}
                />
            </section>
        </div>
    );
}
