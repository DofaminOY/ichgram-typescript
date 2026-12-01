import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { notificationsApi } from "../../api/notificationsApi";
import { NotificationItem } from "./NotificationItem";
import styles from "./NotificationsDrawer.module.css";

/** Загружает уведомления при открытии панели и сохраняет прочтение при переходе. */
export function NotificationsDrawer({ onClose }) {
    const { token } = useAuth();
    const navigate = useNavigate();
    const [view, setView] = useState({
        items: [],
        page: 0,
        hasMore: false,
        loading: true,
        error: "",
    });
    const [request, setRequest] = useState({ page: 1 });
    const [now, setNow] = useState(Date.now);
    const [pending, setPending] = useState(false);
    const [actionError, setActionError] = useState("");
    const mounted = useRef(false);

    useEffect(() => {
        mounted.current = true;
        const timer = window.setInterval(() => setNow(Date.now()), 60_000);
        return () => {
            mounted.current = false;
            window.clearInterval(timer);
        };
    }, []);

    useEffect(() => {
        let active = true;
        if (!token) return;
        notificationsApi
            .getList(request.page, token)
            .then(({ data, meta }) => {
                if (!active) return;
                setView((old) => {
                    const items = new Map(
                        (request.page === 1 ? [] : old.items).map((item) => [item.id, item]),
                    );
                    for (const item of data.notifications) items.set(item.id, item);
                    return {
                        items: [...items.values()],
                        page: request.page,
                        hasMore: Boolean(meta?.hasMore),
                        loading: false,
                        error: "",
                    };
                });
            })
            .catch((error) => {
                if (active)
                    setView((old) => ({
                        ...old,
                        loading: false,
                        error: error.message || "Could not load notifications.",
                    }));
            });
        return () => {
            active = false;
        };
    }, [request, token]);

    // При возвращении в окно перечитываем первую страницу: другой пользователь мог отменить действие.
    useEffect(() => {
        if (!token || pending || view.loading) return undefined;
        function refreshOnFocus() {
            setView((old) => ({ ...old, loading: true, error: "" }));
            setRequest({ page: 1 });
        }
        window.addEventListener("focus", refreshOnFocus);
        return () => window.removeEventListener("focus", refreshOnFocus);
    }, [token, pending, view.loading]);

    /** Обновляет список или загружает очередную страницу без дублей. */
    function load(page) {
        setView((old) => ({ ...old, loading: true, error: "" }));
        setRequest({ page });
    }

    /** Сначала отмечает уведомление прочитанным, затем открывает нужный экран. */
    async function open(item, target) {
        if (pending) return;
        setPending(true);
        setActionError("");
        try {
            if (!item.isRead) await notificationsApi.markRead(item.id, token);
            if (!mounted.current) return;
            setView((old) => ({
                ...old,
                items: old.items.map((entry) =>
                    entry.id === item.id ? { ...entry, isRead: true } : entry,
                ),
            }));
            if (target) {
                onClose?.();
                navigate(target);
            }
        } catch (error) {
            if (mounted.current) {
                if (error.code === "NOTIFICATION_NOT_FOUND") {
                    // Лайк или подписка отменены после загрузки списка.
                    load(1);
                } else {
                    setActionError(error.message || "Could not mark notification as read.");
                }
            }
        } finally {
            if (mounted.current) setPending(false);
        }
    }

    const fresh = view.items.filter((item) => !item.isRead);
    const earlier = view.items.filter((item) => item.isRead);
    /** Рисует только непустые группы, сохраняя порядок событий сервера. */
    function group(title, items) {
        return (
            items.length > 0 && (
                <section className={styles.group} aria-label={title}>
                    <h3>{title}</h3>
                    <ul>
                        {items.map((item) => (
                            <NotificationItem
                                key={item.id}
                                item={item}
                                now={now}
                                onOpen={open}
                                pending={pending || view.loading}
                            />
                        ))}
                    </ul>
                </section>
            )
        );
    }

    return (
        <div className={styles.root}>
            {group("New", fresh)}
            {group("Earlier", earlier)}
            {!view.loading && !view.error && view.items.length === 0 && (
                <p className={styles.message}>No notifications yet.</p>
            )}
            {view.loading && (
                <p className={styles.message} role="status">
                    Loading notifications...
                </p>
            )}
            {view.error && (
                <p role="alert" className={styles.message}>
                    {view.error}
                </p>
            )}
            {actionError && (
                <p role="alert" className={styles.message}>
                    {actionError}
                </p>
            )}
            <div className={styles.controls}>
                {!view.loading && view.error && (
                    <button type="button" onClick={() => load(request.page)}>
                        Retry
                    </button>
                )}
                {!view.loading && !view.error && view.hasMore && (
                    <button type="button" onClick={() => load(view.page + 1)}>
                        Load more
                    </button>
                )}
                {!view.loading && !view.error && (
                    <button type="button" disabled={pending} onClick={() => load(1)}>
                        Refresh
                    </button>
                )}
            </div>
        </div>
    );
}
