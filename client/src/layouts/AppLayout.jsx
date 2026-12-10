import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
    navigationReset,
    overlayClosed,
    overlayToggled,
    postCreated,
    selectOverlay,
} from "../store/navigationSlice";
import { Outlet, useNavigate } from "react-router";
import { Sidebar } from "../components/navigation/Sidebar";
import { MobileNavigation } from "../components/navigation/MobileNavigation";
import { Footer } from "../components/navigation/Footer";
import { SearchDrawer } from "../components/search/SearchDrawer";
import { NotificationsDrawer } from "../components/notifications/NotificationsDrawer";
import { PostEditorDialog } from "../components/posts/PostEditorDialog";
import { useAuth } from "../hooks/useAuth";
import { useUnreadMessages } from "../hooks/useUnreadMessages";
import { useUnreadNotifications } from "../hooks/useUnreadNotifications";
import styles from "./AppLayout.module.css";
/** Строит оболочку основных страниц с навигацией и временными диалогами. */
export function AppLayout() {
    const dispatch = useDispatch();
    const overlay = useSelector(selectOverlay);
    useEffect(
        () => () => {
            dispatch(navigationReset());
        },
        [dispatch],
    );
    const navigate = useNavigate();
    const { token, user } = useAuth();
    const unreadCount = useUnreadMessages(token, user?.id);
    const { hasUnread: hasUnreadNotifications, dismiss: dismissNotifications } =
        useUnreadNotifications(token, user?.id, overlay === "notifications");
    useEffect(() => {
        if (overlay === null || overlay === "create") return;
        /** Закрывает открытую панель или диалог по клавише Escape. */
        const onKeyDown = (event) => {
            if (event.key === "Escape") dispatch(overlayClosed());
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [overlay, dispatch]);
    /** Закрывает текущую боковую панель или диалог. */
    const close = () => dispatch(overlayClosed());
    /** Открывает запрошенную панель или диалог. */
    const open = (next) => {
        if (next === "notifications" && overlay !== "notifications") dismissNotifications();
        dispatch(overlayToggled(next));
    };
    /** Закрывает редактор, обновляет ленту и открывает Home после сохранения. */
    const handlePostCreated = () => {
        dispatch(postCreated());
        navigate("/");
    };
    return (
        <div className={styles.shell}>
            <Sidebar
                activeOverlay={overlay}
                unreadCount={unreadCount}
                hasUnreadNotifications={hasUnreadNotifications}
                onNavigate={close}
                onSearch={() => open("search")}
                onNotifications={() => open("notifications")}
                onCreate={() => open("create")}
            />
            <div
                className={styles.content}
                inert={overlay === "notifications" || overlay === "search"}
            >
                <main className={styles.main} id="main-content">
                    <Outlet />
                </main>
                <Footer
                    onNavigate={close}
                    onSearch={() => open("search")}
                    onNotifications={() => open("notifications")}
                    onCreate={() => open("create")}
                />
            </div>
            <MobileNavigation
                activeOverlay={overlay}
                unreadCount={unreadCount}
                hasUnreadNotifications={hasUnreadNotifications}
                onNavigate={close}
                onSearch={() => open("search")}
                onNotifications={() => open("notifications")}
                onCreate={() => open("create")}
            />
            {overlay && (
                <div
                    className={`${styles.overlayRoot} ${overlay === "notifications" || overlay === "search" ? styles.notificationsOverlay : ""}`}
                >
                    <button className={styles.backdrop} aria-label="Close panel" onClick={close} />
                    <section
                        className={
                            overlay === "create"
                                ? styles.dialog
                                : `${styles.drawer} ${overlay === "notifications" || overlay === "search" ? styles.notificationsPanel : ""}`
                        }
                        role="dialog"
                        aria-modal={overlay === "create" ? true : undefined}
                        aria-label={
                            overlay === "create"
                                ? "Create post"
                                : overlay === "notifications"
                                  ? "Notifications"
                                  : "Search"
                        }
                    >
                        {overlay === "search" && (
                            <div className={styles.overlayHeader}>
                                <strong>{overlay === "search" ? "Search" : "Notifications"}</strong>
                                <button type="button" className={styles.close} onClick={close}>
                                    Close
                                </button>
                            </div>
                        )}
                        {overlay === "search" && <SearchDrawer onClose={close} />}
                        {overlay === "notifications" && (
                            <>
                                <div className={styles.notificationsHeader}>
                                    <h2>Notifications</h2>
                                    <button
                                        type="button"
                                        className={styles.notificationsClose}
                                        aria-label="Close notifications"
                                        onClick={close}
                                    >
                                        ×
                                    </button>
                                </div>
                                <NotificationsDrawer onClose={close} />
                            </>
                        )}
                        {overlay === "create" && (
                            <PostEditorDialog onCreated={handlePostCreated} onClose={close} />
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}
