import { useEffect, useRef } from "react";
import { PostCard } from "./PostCard";
import styles from "./PostDetailsDialog.module.css";

/** Открывает публикацию через существующую карточку с лайками и комментариями. */
export function PostDetailsDialog({
    post,
    open,
    onClose,
    onPostUpdate,
    onPostDelete,
    focusCommentId,
    focusComposer,
    historyModal = false,
}) {
    const dialogRef = useRef(null);
    const backdropPointer = useRef(null);
    const postId = post?.id;

    useEffect(() => {
        if (!open || !postId) return undefined;
        const previousFocus = document.activeElement;
        dialogRef.current?.focus({ preventScroll: true });
        return () => {
            if (!historyModal && previousFocus?.isConnected)
                previousFocus.focus({ preventScroll: true });
        };
    }, [open, postId, historyModal]);

    useEffect(() => {
        if (!open || !postId) return undefined;
        function handleKey(event) {
            if (document.querySelector("[data-post-child]")) return;
            if (event.key === "Escape" && !event.defaultPrevented) {
                event.preventDefault();
                onClose();
            }
            if (event.key !== "Tab") return;
            const dialog = dialogRef.current;
            if (!dialog) return;
            const items = [
                ...dialog.querySelectorAll(
                    'button:not([disabled]), a[href], textarea:not([disabled]), input:not([disabled]), [tabindex="0"]',
                ),
            ].filter((item) => item.getClientRects().length > 0);
            const first = items[0];
            const last = items.at(-1);
            if (!first) {
                event.preventDefault();
                return;
            }
            if (
                !dialog.contains(document.activeElement) ||
                document.activeElement === dialog ||
                (event.shiftKey && document.activeElement === first) ||
                (!event.shiftKey && document.activeElement === last)
            ) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            }
        }
        document.addEventListener("keydown", handleKey);
        return () => document.removeEventListener("keydown", handleKey);
    }, [open, postId, onClose]);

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
            onPointerDown={(event) => {
                backdropPointer.current =
                    event.target === event.currentTarget && event.button === 0 && event.isPrimary
                        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
                        : null;
            }}
            onPointerUp={(event) => {
                const start = backdropPointer.current;
                backdropPointer.current = null;
                if (
                    start?.id === event.pointerId &&
                    event.target === event.currentTarget &&
                    Math.hypot(event.clientX - start.x, event.clientY - start.y) < 12 &&
                    !document.querySelector("[data-post-child]")
                )
                    onClose();
            }}
            onPointerCancel={() => {
                backdropPointer.current = null;
            }}
        >
            <section
                ref={dialogRef}
                className={styles.dialog}
                role="dialog"
                aria-modal="true"
                aria-label={`Post by @${post.author.username}`}
                aria-description="Press Escape, use browser Back, or tap outside to close. On touch screens, swipe down on the photo."
                tabIndex={-1}
                data-post-scroll
            >
                <PostCard
                    key={post.id}
                    post={post}
                    detail
                    onDismissPhoto={onClose}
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
