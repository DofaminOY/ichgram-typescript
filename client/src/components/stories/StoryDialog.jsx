import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import styles from "./Stories.module.css";

/** Открывает нативный диалог поверх приложения и возвращает фокус при закрытии. */
export function StoryDialog({ label, onClose, children, viewer = false }) {
    const dialog = useRef(null);
    useEffect(() => {
        const element = dialog.current;
        const previous = document.activeElement;
        element.showModal();
        return () => {
            element.close();
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        };
    }, []);
    return createPortal(
        <dialog
            ref={dialog}
            className={`${styles.dialog} ${viewer ? styles.viewerDialog : ""}`}
            aria-label={label}
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
        >
            {children}
        </dialog>,
        document.body,
    );
}
