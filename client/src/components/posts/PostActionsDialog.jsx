import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import styles from "./PostActionsDialog.module.css";

/** Показывает доступные действия; удаление требует отдельного подтверждения. */
export function PostActionsDialog({
    postId,
    isOwner,
    onClose,
    onDelete,
    onEdit,
    onNavigate,
    pending,
    error,
}) {
    const [confirming, setConfirming] = useState(false);
    const [copyMessage, setCopyMessage] = useState("");
    const titleId = useId();
    const cancelRef = useRef(null);
    useEffect(() => {
        const previous = document.activeElement;
        cancelRef.current?.focus();
        return () => previous?.focus?.();
    }, []);
    useEffect(() => {
        function handleEscape(event) {
            if (event.key === "Escape" && !pending) onClose();
        }
        document.addEventListener("keydown", handleEscape);
        return () => document.removeEventListener("keydown", handleEscape);
    }, [onClose, pending]);

    /** Копирует постоянный URL, а при отказе браузера показывает честную ошибку. */
    async function copyLink() {
        try {
            await navigator.clipboard.writeText(
                new URL(`/posts/${postId}`, window.location.origin).href,
            );
            onClose();
        } catch {
            setCopyMessage("Could not copy automatically. Open the post and copy its address.");
        }
    }

    return (
        <div className={styles.overlay} data-post-child="true">
            <button
                type="button"
                className={styles.backdrop}
                aria-label="Close post menu"
                onClick={onClose}
                disabled={pending}
            />
            <section
                className={styles.dialog}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
            >
                <h2 id={titleId} className={confirming ? styles.title : styles.srOnly}>
                    {confirming ? "Delete post?" : "Post actions"}
                </h2>
                {confirming && (
                    <p className={styles.description}>
                        This post, its likes and comments will be permanently deleted.
                    </p>
                )}
                {error && (
                    <p role="alert" className={styles.error}>
                        {error}
                    </p>
                )}
                {copyMessage && (
                    <p role="alert" className={styles.error}>
                        {copyMessage}
                    </p>
                )}
                <div className={styles.options}>
                    {confirming ? (
                        <button
                            type="button"
                            className={styles.delete}
                            onClick={onDelete}
                            disabled={pending}
                        >
                            {pending ? "Deleting..." : "Yes, delete"}
                        </button>
                    ) : (
                        <>
                            {isOwner && (
                                <>
                                    <button
                                        type="button"
                                        className={styles.delete}
                                        onClick={() => setConfirming(true)}
                                    >
                                        Delete
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.cancel}
                                        onClick={onEdit}
                                    >
                                        Edit
                                    </button>
                                </>
                            )}
                            <Link
                                className={styles.cancel}
                                to={`/posts/${postId}`}
                                onClick={() => {
                                    onClose();
                                    onNavigate?.();
                                }}
                            >
                                Go to post
                            </Link>
                            <button type="button" className={styles.cancel} onClick={copyLink}>
                                Copy link
                            </button>
                        </>
                    )}
                    <button
                        ref={cancelRef}
                        type="button"
                        className={styles.cancel}
                        onClick={onClose}
                        disabled={pending}
                    >
                        Cancel
                    </button>
                </div>
            </section>
        </div>
    );
}
