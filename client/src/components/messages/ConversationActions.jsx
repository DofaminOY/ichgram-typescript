import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../ui/Icon";
import styles from "./ConversationActions.module.css";

/** Два явных режима удаления с отдельным подтверждением. */
export function ConversationActions({ username, onDelete }) {
    const [opened, setOpened] = useState(false);
    const [scope, setScope] = useState(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const busy = useRef(false);
    const dialog = useRef(null);
    const trigger = useRef(null);
    const cancelButton = useRef(null);
    const titleId = useId();
    const descriptionId = useId();

    useEffect(() => {
        if (!opened) return;
        const element = dialog.current;
        const button = trigger.current;
        element.showModal();
        return () => {
            if (element.open) element.close();
            if (button?.isConnected) button.focus();
        };
    }, [opened]);
    useEffect(() => {
        if (opened) cancelButton.current?.focus();
    }, [opened, scope]);

    function close() {
        if (busy.current) return;
        setOpened(false);
        setScope(null);
        setError("");
    }

    async function confirm() {
        if (!scope || busy.current) return;
        busy.current = true;
        setPending(true);
        setError("");
        try {
            await onDelete(scope);
            setOpened(false);
            setScope(null);
        } catch (cause) {
            setError(cause.message || "Could not delete the conversation.");
        } finally {
            busy.current = false;
            setPending(false);
        }
    }

    return (
        <>
            <button
                ref={trigger}
                className={styles.trigger}
                type="button"
                aria-label="Conversation actions"
                aria-haspopup="dialog"
                aria-expanded={opened}
                onClick={() => setOpened(true)}
            >
                <Icon name="more" size={24} />
            </button>
            {opened &&
                createPortal(
                    <dialog
                        ref={dialog}
                        className={styles.dialog}
                        aria-labelledby={titleId}
                        aria-describedby={scope ? descriptionId : undefined}
                        onCancel={(event) => {
                            event.preventDefault();
                            close();
                        }}
                        onClick={(event) => {
                            if (event.target === event.currentTarget) close();
                        }}
                    >
                        <section className={styles.content}>
                            <h2 id={titleId} className={styles.title}>
                                {scope === "everyone"
                                    ? "Delete for everyone?"
                                    : scope === "me"
                                      ? "Delete for me?"
                                      : "Conversation actions"}
                            </h2>
                            {scope && (
                                <p id={descriptionId} className={styles.description}>
                                    {scope === "everyone"
                                        ? `All existing messages with @${username} will be permanently deleted for both of you. This cannot be undone.`
                                        : `Your conversation with @${username} will be hidden from your account. The other person keeps their copy. New messages will start a new visible history.`}
                                </p>
                            )}
                            {error && (
                                <p role="alert" className={styles.error}>
                                    {error}
                                </p>
                            )}
                            {scope ? (
                                <button
                                    type="button"
                                    className={styles.danger}
                                    disabled={pending}
                                    onClick={confirm}
                                >
                                    {pending ? "Deleting..." : "Yes, delete"}
                                </button>
                            ) : (
                                <>
                                    <button
                                        type="button"
                                        className={styles.danger}
                                        onClick={() => setScope("me")}
                                    >
                                        Delete for me
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.danger}
                                        onClick={() => setScope("everyone")}
                                    >
                                        Delete for everyone
                                    </button>
                                </>
                            )}
                            <button
                                ref={cancelButton}
                                type="button"
                                className={styles.cancel}
                                disabled={pending}
                                onClick={close}
                            >
                                Cancel
                            </button>
                        </section>
                    </dialog>,
                    document.body,
                )}
        </>
    );
}
