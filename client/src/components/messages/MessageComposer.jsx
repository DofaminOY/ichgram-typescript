import { useState } from "react";
import styles from "./MessageComposer.module.css";

/** Отправляет текст длиной 1–2000 символов без прикреплённых файлов. */
export function MessageComposer({ onSend, disabled }) {
    const [draft, setDraft] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const length = Array.from(draft.trim()).length;

    async function handleSubmit(event) {
        event.preventDefault();
        if (!length || length > 2000 || sending || disabled) return;
        setSending(true);
        setError("");
        try {
            await onSend(draft.trim());
            setDraft("");
        } catch (cause) {
            setError(cause.message || "Could not send message.");
        } finally {
            setSending(false);
        }
    }

    return (
        <form className={styles.form} onSubmit={handleSubmit}>
            <label className={styles.label} htmlFor="message-composer">
                Message
            </label>
            <div className={styles.row}>
                <textarea
                    id="message-composer"
                    className={styles.input}
                    value={draft}
                    placeholder="Message..."
                    maxLength={2000}
                    rows={2}
                    disabled={disabled || sending}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (
                            event.key === "Enter" &&
                            !event.shiftKey &&
                            !event.nativeEvent.isComposing
                        ) {
                            event.preventDefault();
                            event.currentTarget.form?.requestSubmit();
                        }
                    }}
                />
                <button
                    className={styles.send}
                    type="submit"
                    disabled={disabled || sending || !length || length > 2000}
                >
                    {sending ? "Sending..." : "Send"}
                </button>
            </div>
            {error && (
                <p className={styles.error} role="alert">
                    {error}
                </p>
            )}
        </form>
    );
}
