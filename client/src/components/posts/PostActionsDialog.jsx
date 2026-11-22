import { useEffect, useId, useRef, useState } from "react";
import styles from "./PostActionsDialog.module.css";

/** Показывает действия с собственным постом в модальном окне в стиле Instagram. */
export function PostActionsDialog({ onClose, onDelete, pending, error }) {
    const [confirming, setConfirming] = useState(false);
    const titleId = useId();
    const cancelRef = useRef(null);

    // Диалог закрывается по Escape; во время удаления повторные действия запрещены.
    useEffect(() => {
        cancelRef.current?.focus();
        function handleEscape(event) {
            if (event.key === "Escape" && !pending) onClose();
        }
        document.addEventListener("keydown", handleEscape);
        return () => document.removeEventListener("keydown", handleEscape);
    }, [onClose, pending]);

    return (
        <div className={styles.overlay}>
            <button
                type="button"
                className={styles.backdrop}
                aria-label="Close post menu"
                onClick={onClose}
                disabled={pending}
            />
            <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
                <h2 id={titleId} className={styles.title}>
                    {confirming ? "Delete post?" : "Post actions"}
                </h2>
                {confirming && (
                    <p className={styles.description}>
                        This post, its likes and comments will be permanently deleted.
                    </p>
                )}
                {error && <p role="alert" className={styles.error}>{error}</p>}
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
                        <button
                            type="button"
                            className={styles.delete}
                            onClick={() => setConfirming(true)}
                        >
                            Delete post
                        </button>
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
