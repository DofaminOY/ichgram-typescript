import { useCallback, useEffect, useRef, useState } from "react";
import { notificationsApi } from "../api/notificationsApi";
import { waitForReads } from "../lib/notificationReads";
import { connectChat, releaseChat } from "../lib/socketClient";

/** Источник истины — MongoDB. При открытой панели точка скрыта. */
export function useUnreadNotifications(token, userId, isOpen) {
    const [snapshot, setSnapshot] = useState(null);
    const revision = useRef(0);
    // Старый ответ не должен вернуть точку сразу после открытия панели.
    const dismiss = useCallback(() => {
        revision.current += 1;
        setSnapshot(null);
    }, []);

    useEffect(() => {
        if (!token || !userId || isOpen) return;
        const current = revision.current;
        let active = true;
        let running = false;
        let dirty = false;
        const socket = connectChat(token);
        const valid = () => active && revision.current === current;

        async function refresh() {
            if (!valid()) return;
            if (running) {
                dirty = true;
                return;
            }
            running = true;
            try {
                // Закрытие панели может опередить завершение PATCH-запросов.
                await waitForReads(userId);
                if (!valid()) return;
                const result = await notificationsApi.getUnreadCount(token);
                if (valid() && !dirty && Number.isSafeInteger(result.count) && result.count >= 0) {
                    setSnapshot({ userId, unread: result.count > 0 });
                }
            } catch {
                // При сбое сети оставляем последнее известное состояние.
            } finally {
                running = false;
                if (dirty && valid()) {
                    dirty = false;
                    void refresh();
                }
            }
        }
        function onVisible() {
            if (document.visibilityState === "visible") void refresh();
        }
        socket.on("notificationsChanged", refresh);
        socket.on("connect", refresh);
        window.addEventListener("focus", onVisible);
        document.addEventListener("visibilitychange", onVisible);
        const timer = setInterval(onVisible, 30000);
        void refresh();
        return () => {
            active = false;
            clearInterval(timer);
            window.removeEventListener("focus", onVisible);
            document.removeEventListener("visibilitychange", onVisible);
            socket.off("notificationsChanged", refresh);
            socket.off("connect", refresh);
            releaseChat(token, socket);
        };
    }, [token, userId, isOpen]);

    return {
        hasUnread: Boolean(
            token && userId && !isOpen && snapshot?.userId === userId && snapshot.unread,
        ),
        dismiss,
    };
}
