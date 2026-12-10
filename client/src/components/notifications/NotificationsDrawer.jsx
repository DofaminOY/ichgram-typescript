import { useViewState } from "../../store/useViewState";
import { notificationsSlice } from "../../store/viewSlices";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { notificationsApi } from "../../api/notificationsApi";
import { markAllReadOnce, markReadOnce, waitForReads } from "../../lib/notificationReads";
import { NotificationItem } from "./NotificationItem";
import styles from "./NotificationsDrawer.module.css";

/** Сохраняет прочтение событий открытия, не меняя группы до закрытия панели. */
export function NotificationsDrawer({ onClose }) {
    const { token, user } = useAuth();
    const accountId = user?.id ?? token;
    const navigate = useNavigate();
    const [
        { view, request, pending, actionError },
        { setView, setRequest, setPending, setActionError },
    ] = useViewState(notificationsSlice);
    const [now, setNow] = useState(Date.now);
    const mounted = useRef(false);
    // New остаётся снимком текущего открытия, даже после Refresh или смены фокуса.
    const displayedNew = useRef(new Set());
    const confirmedReads = useRef(new Set());
    const openingBoundary = useRef(null);
    const batchReadAt = useRef(null);
    const batchComplete = useRef(false);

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
        setActionError("");
        waitForReads(accountId)
            .then(() => {
                if (!active) return null;
                return notificationsApi.getList(request.page, token);
            })
            .then((response) => {
                if (!active || !response) return;
                const { data, meta } = response;
                // Первый успешный ответ задаёт границу всего открытия, а не только 8 записей.
                if (openingBoundary.current === null && typeof data.readThrough === "string") {
                    openingBoundary.current = data.readThrough;
                }
                const boundary = openingBoundary.current;
                const coveredByOpening = (item) =>
                    boundary !== null && Date.parse(item.createdAt) <= Date.parse(boundary);
                const unread = data.notifications.filter(
                    (item) => !item.isRead && !confirmedReads.current.has(item.id),
                );
                for (const item of data.notifications) {
                    if (item.isRead) confirmedReads.current.add(item.id);
                    // При Load more сохраняем New и для событий, прочитанных общим PATCH.
                    if (
                        !item.isRead ||
                        (batchReadAt.current && item.readAt === batchReadAt.current)
                    ) {
                        displayedNew.current.add(item.id);
                    }
                }
                const itemsToDisplay = data.notifications.map((item) =>
                    displayedNew.current.has(item.id) ? { ...item, isRead: false } : item,
                );
                setView((old) => {
                    const items = new Map(
                        (request.page === 1 ? [] : old.items).map((item) => [item.id, item]),
                    );
                    for (const item of itemsToDisplay) items.set(item.id, item);
                    return {
                        items: [...items.values()],
                        page: request.page,
                        hasMore: Boolean(meta?.hasMore),
                        loading: false,
                        error: "",
                    };
                });
                // Один PATCH охватывает весь архив на момент открытия, без загрузки фотографий.
                if (boundary !== null && !batchComplete.current) {
                    markAllReadOnce(accountId, boundary, token)
                        .then((result) => {
                            if (!mounted.current) return;
                            batchComplete.current = true;
                            batchReadAt.current = result.readAt;
                            for (const item of unread) {
                                if (coveredByOpening(item)) confirmedReads.current.add(item.id);
                            }
                        })
                        .catch((error) => {
                            if (active)
                                setActionError(
                                    error?.message || "Could not mark notifications as read.",
                                );
                        });
                }
                // Новые события после границы читаем только если они действительно загружены.
                // При ответе старой версии API остаётся совместимое чтение по одному событию.
                for (const item of unread.filter((item) => !coveredByOpening(item))) {
                    markReadOnce(accountId, item.id, token)
                        .then(() => {
                            if (mounted.current) confirmedReads.current.add(item.id);
                        })
                        .catch((error) => {
                            if (active && error?.code !== "NOTIFICATION_NOT_FOUND") {
                                setActionError(
                                    error?.message || "Could not mark notification as read.",
                                );
                            }
                        });
                }
            })
            .catch((error) => {
                if (active)
                    setView((old) => ({
                        ...old,
                        loading: false,
                        error: error?.message || "Could not load notifications.",
                    }));
            });
        return () => {
            active = false;
        };
    }, [request, token, accountId, setView, setActionError]);

    // При возвращении в окно перечитываем первую страницу: другой пользователь мог отменить действие.
    useEffect(() => {
        if (!token || pending || view.loading) return undefined;
        function refreshOnFocus() {
            setView((old) => ({ ...old, loading: true, error: "" }));
            setRequest({ page: 1 });
        }
        window.addEventListener("focus", refreshOnFocus);
        return () => window.removeEventListener("focus", refreshOnFocus);
    }, [token, pending, view.loading, setView, setRequest]);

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
            if (!item.isRead && !confirmedReads.current.has(item.id)) {
                await markReadOnce(accountId, item.id, token);
            }
            if (!mounted.current) return;
            confirmedReads.current.add(item.id);
            // Даже при явном нажатии группа не меняется до следующего открытия.
            if (target) {
                onClose?.();
                navigate(target);
            }
        } catch (error) {
            if (mounted.current) {
                if (error?.code === "NOTIFICATION_NOT_FOUND") {
                    // Лайк или подписка отменены после загрузки списка.
                    load(1);
                } else {
                    setActionError(error?.message || "Could not mark notification as read.");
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
