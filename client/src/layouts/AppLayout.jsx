import { useEffect, useState } from "react";
import { Outlet, useNavigate } from "react-router";
import { Sidebar } from "../components/navigation/Sidebar";
import { MobileNavigation } from "../components/navigation/MobileNavigation";
import { Footer } from "../components/navigation/Footer";
import { SearchDrawer } from "../components/search/SearchDrawer";
import { NotificationsDrawer } from "../components/notifications/NotificationsDrawer";
import { PostEditorDialog } from "../components/posts/PostEditorDialog";
import { useAuth } from "../hooks/useAuth";
import { useUnreadMessages } from "../hooks/useUnreadMessages";
import styles from "./AppLayout.module.css";
/** Строит оболочку основных страниц с навигацией и временными диалогами. */
export function AppLayout() {
    const [overlay, setOverlay] = useState(null);
    const [feedRevision, setFeedRevision] = useState(0);
    const navigate = useNavigate();
    const { token, user } = useAuth();
    const unreadCount = useUnreadMessages(token, user?.id);
    useEffect(() => {
        if (overlay === null || overlay === "create") return;
        /** Закрывает открытую панель или диалог по клавише Escape. */
        const onKeyDown = (event) => {
            if (event.key === "Escape") setOverlay(null);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [overlay]);
    /** Закрывает текущую боковую панель или диалог. */
    const close = () => setOverlay(null);
    /** Открывает запрошенную панель или диалог. */
    const open = (next) => setOverlay((current) => (current === next ? null : next));
    /** Закрывает редактор, обновляет ленту и открывает Home после сохранения. */
    const handlePostCreated = () => {
        setOverlay(null);
        setFeedRevision((revision) => revision + 1);
        navigate("/");
    };
    return (
        <div className={styles.shell}>
            <Sidebar
                activeOverlay={overlay}
                unreadCount={unreadCount}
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
                    <Outlet context={{ feedRevision, messagesCanRead: overlay === null }} />
                </main>
                <Footer onNavigate={close} onSearch={() => open("search")} onNotifications={() => open("notifications")} onCreate={() => open("create")} />
            </div>
            <MobileNavigation
                activeOverlay={overlay}
                unreadCount={unreadCount}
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
