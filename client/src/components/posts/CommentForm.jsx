import { useEffect, useId, useRef, useState } from "react";
import styles from "./CommentForm.module.css";

const MAX_LENGTH = 1000;

/** Проверяет текст перед отправкой и очищает форму только после успеха. */
export function CommentForm({ onSubmit, disabled = false, replyTarget = null, onCancelReply }) {
    const [text, setText] = useState("");
    const inputId = useId();
    const inputRef = useRef(null);
    const replyId = replyTarget?.id;
    useEffect(() => {
        if (replyId) inputRef.current?.focus();
    }, [replyId]);
    const length = Array.from(text.trim()).length;
    const canSubmit = !disabled && length > 0 && length <= MAX_LENGTH;

    /** Ограничивает ввод по числу символов, как в серверной валидации. */
    function handleChange(event) {
        const nextText = event.target.value;
        if (Array.from(nextText).length <= MAX_LENGTH) {
            setText(nextText);
        }
    }

    /** Оставляет текст в поле, если сервер не сохранил комментарий. */
    async function handleSubmit(event) {
        event.preventDefault();
        if (!canSubmit) return;
        const saved = await onSubmit(text.trim());
        if (saved) setText("");
    }

    return (
        <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.replyHeader}>
                <label className={styles.label} htmlFor={inputId}>
                    {replyTarget ? `Replying to @${replyTarget.author.username}` : "Comment"}
                </label>
                {replyTarget && (
                    <button
                        className={styles.cancelReply}
                        type="button"
                        disabled={disabled}
                        onClick={onCancelReply}
                    >
                        Cancel reply
                    </button>
                )}
            </div>
            <textarea
                id={inputId}
                ref={inputRef}
                className={styles.textarea}
                aria-label={
                    replyTarget ? `Reply to @${replyTarget.author.username}` : "New comment"
                }
                placeholder={replyTarget ? "Write a reply..." : "Add a comment..."}
                value={text}
                onChange={handleChange}
                disabled={disabled}
                rows={2}
            />
            <div className={styles.footer}>
                <span className={styles.counter}>
                    {length} / {MAX_LENGTH}
                </span>
                <button className={styles.submit} type="submit" disabled={!canSubmit}>
                    {disabled ? "Sending..." : "Send"}
                </button>
            </div>
        </form>
    );
}
