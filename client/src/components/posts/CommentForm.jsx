import { useId, useState } from "react";
import styles from "./CommentForm.module.css";

const MAX_LENGTH = 1000;

/** Проверяет текст перед отправкой и очищает форму только после успеха. */
export function CommentForm({ onSubmit, disabled = false }) {
    const [text, setText] = useState("");
    const inputId = useId();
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
            <label className={styles.label} htmlFor={inputId}>
                Comment
            </label>
            <textarea
                id={inputId}
                className={styles.textarea}
                aria-label="New comment"
                placeholder="Add a comment..."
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
