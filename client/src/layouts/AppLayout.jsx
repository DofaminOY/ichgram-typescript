import { useEffect, useState } from "react";
import { Outlet, useNavigate } from "react-router";
import { Sidebar } from "../components/navigation/Sidebar";
import { MobileNavigation } from "../components/navigation/MobileNavigation";
import { Footer } from "../components/navigation/Footer";
import { SearchDrawer } from "../components/search/SearchDrawer";
import { NotificationsDrawer } from "../components/notifications/NotificationsDrawer";
import { PostEditorDialog } from "../components/posts/PostEditorDialog";
import styles from "./AppLayout.module.css";
/** Строит оболочку основных страниц с навигацией и временными диалогами. */
export function AppLayout() {
    const [overlay, setOverlay] = useState(null);
    const [feedRevision, setFeedRevision] = useState(0);
    const navigate = useNavigate();
    useEffect(() => {
        if (overlay === null)
            return;
        /** Закрывает открытую панель или диалог по клавише Escape. */
        const onKeyDown = (event) => {
            if (event.key === "Escape")
                setOverlay(null);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [overlay]);
    /** Закрывает текущую боковую панель или диалог. */
    const close = () => setOverlay(null);
    /** Открывает запрошенную панель или диалог. */
    const open = (next) => setOverlay(next);
    /** Закрывает редактор, обновляет ленту и открывает Home после сохранения. */
    const handlePostCreated = () => {
        setOverlay(null);
        setFeedRevision((revision) => revision + 1);
        navigate("/");
    };
    return (<div className={styles.shell}>
        <Sidebar onSearch={() => open("search")} onNotifications={() => open("notifications")} onCreate={() => open("create")} />
        <div className={styles.content}>
            <main className={styles.main} id="main-content"><Outlet context={{ feedRevision }} /></main>
            <Footer />
        </div>
        <MobileNavigation onSearch={() => open("search")} onNotifications={() => open("notifications")} onCreate={() => open("create")} />
        {overlay && (<div className={styles.overlayRoot}>
            <button className={styles.backdrop} aria-label="Close panel" onClick={close} />
            <section className={overlay === "create" ? styles.dialog : styles.drawer} role="dialog" aria-modal="true" aria-label={overlay === "create" ? "Створити публікацію" : `${overlay} preview`}>
                <div className={styles.overlayHeader}>
                    <strong>{overlay === "create" ? "Створити публікацію" : overlay === "search" ? "Search" : "Notifications"}</strong>
                    <button type="button" className={styles.close} onClick={close}>Закрити</button>
                </div>
                {overlay === "search" && <SearchDrawer />}
                {overlay === "notifications" && <NotificationsDrawer />}
                {overlay === "create" && <PostEditorDialog onCreated={handlePostCreated} />}
            </section>
        </div>)}
    </div>);
}
