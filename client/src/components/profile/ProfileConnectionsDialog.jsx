import { useViewState } from "../../store/useViewState";
import { connectionsSlice } from "../../store/viewSlices";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { followsApi } from "../../api/followsApi";
import { useAuth } from "../../hooks/useAuth";
import { Avatar } from "../ui/Avatar";
import styles from "./ProfileConnectionsDialog.module.css";

/** Показывает реальные списки связей, сохраняя серверную пагинацию. */
export function ProfileConnectionsDialog({ userId, kind, onClose }) {
    const { token } = useAuth();
    const [
        { view, requestPage, retry },
        { setView, setRequestPage, setRetry },
    ] = useViewState(connectionsSlice);
    const closeRef = useRef(null);
    const panelRef = useRef(null);
    const title = kind === "followers" ? "Followers" : "Following";

    useEffect(() => {
        const previous = document.activeElement;
        closeRef.current?.focus();
        return () => previous?.focus?.();
    }, []);
    useEffect(() => {
        function onKey(event) {
            if (event.key === "Escape") onClose();
            if (event.key !== "Tab") return;
            const elements = panelRef.current?.querySelectorAll("button:not(:disabled), a[href]");
            if (!elements?.length) return;
            const first = elements[0],
                last = elements[elements.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            }
            if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
    useEffect(() => {
        let active = true;
        followsApi
            .getConnections(userId, kind, requestPage, token)
            .then(({ data, meta }) => {
                if (!active) return;
                setView((old) => {
                    const items = new Map(
                        (requestPage === 1 ? [] : old.items).map((item) => [item.id, item]),
                    );
                    for (const item of data[kind]) items.set(item.id, item);
                    return {
                        items: [...items.values()],
                        page: requestPage,
                        hasMore: Boolean(meta?.hasMore),
                        loading: false,
                        error: "",
                    };
                });
            })
            .catch((cause) => {
                if (active)
                    setView((old) => ({
                        ...old,
                        loading: false,
                        error: cause.message || "Could not load users.",
                    }));
            });
        return () => {
            active = false;
        };
    }, [userId, kind, requestPage, token, retry, setView]);
    /** Повторяет текущую страницу или запрашивает следующую. */
    function loadNext() {
        setView((old) => ({ ...old, loading: true, error: "" }));
        if (view.error) setRetry((old) => old + 1);
        else setRequestPage(view.page + 1);
    }
    return createPortal(
        <div className={styles.overlay}>
            <button
                type="button"
                className={styles.backdrop}
                onClick={onClose}
                aria-label="Close connections backdrop"
            />
            <section
                ref={panelRef}
                className={styles.dialog}
                role="dialog"
                aria-modal="true"
                aria-label={title}
            >
                <header className={styles.header}>
                    <h2>{title}</h2>
                    <button
                        ref={closeRef}
                        className={styles.close}
                        type="button"
                        onClick={onClose}
                        aria-label="Close connections"
                    >
                        ×
                    </button>
                </header>
                <div className={styles.list}>
                    {view.items.map((item) => (
                        <Link
                            className={styles.item}
                            key={item.id}
                            to={`/profile/${item.id}`}
                            onClick={onClose}
                        >
                            <Avatar
                                src={item.profileImage}
                                username={item.username}
                                size={44}
                                decorative
                            />
                            <span>
                                <strong>{item.username}</strong>
                                <span className={styles.name}>{item.fullName}</span>
                            </span>
                        </Link>
                    ))}
                    {!view.loading && !view.error && view.items.length === 0 && (
                        <p className={styles.message}>No users yet.</p>
                    )}
                    {view.loading && (
                        <p className={styles.message} role="status">
                            Loading...
                        </p>
                    )}
                    {view.error && (
                        <p className={styles.message} role="alert">
                            {view.error}
                        </p>
                    )}
                    {!view.loading && (view.hasMore || view.error) && (
                        <button type="button" className={styles.more} onClick={loadNext}>
                            {view.error ? "Retry" : "Load more"}
                        </button>
                    )}
                </div>
            </section>
        </div>,
        document.body,
    );
}
