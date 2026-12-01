import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { countReceived, countCleared, selectUnreadSnapshot } from "../store/unreadSlice";
import { messagesApi } from "../api/messagesApi";
import { connectChat, releaseChat, MESSAGES_READ_EVENT } from "../lib/socketClient";

/** Сервер — единственный источник счётчика; события лишь запрашивают актуальное число. */
export function useUnreadMessages(token, userId) {
    const dispatch = useDispatch();
    const snapshot = useSelector(selectUnreadSnapshot);
    useEffect(
        () => () => {
            dispatch(countCleared());
        },
        [dispatch],
    );

    useEffect(() => {
        if (!token || !userId) return;
        let active = true;
        let running = false;
        let dirty = false;
        const socket = connectChat(token);

        async function refresh() {
            if (!active) return;
            if (running) {
                dirty = true;
                return;
            }
            running = true;
            try {
                const result = await messagesApi.getUnreadCount(token);
                if (active && !dirty && Number.isSafeInteger(result.count) && result.count >= 0) {
                    dispatch(countReceived({ userId, count: result.count }));
                }
            } catch {
                // При временной сетевой ошибке сохраняем последнее известное число.
            } finally {
                running = false;
                if (dirty && active) {
                    dirty = false;
                    void refresh();
                }
            }
        }
        function onReceive(message) {
            if (message.recipientId === userId) void refresh();
        }
        function onVisible() {
            if (document.visibilityState === "visible") void refresh();
        }
        socket.on("receiveMessage", onReceive);
        socket.on("messagesRead", refresh);
        socket.on("connect", refresh);
        window.addEventListener(MESSAGES_READ_EVENT, refresh);
        window.addEventListener("focus", onVisible);
        document.addEventListener("visibilitychange", onVisible);
        // Резерв на случай пропущенного события или разрыва соединения.
        const timer = setInterval(onVisible, 30000);
        void refresh();
        return () => {
            active = false;
            clearInterval(timer);
            window.removeEventListener(MESSAGES_READ_EVENT, refresh);
            window.removeEventListener("focus", onVisible);
            document.removeEventListener("visibilitychange", onVisible);
            socket.off("receiveMessage", onReceive);
            socket.off("messagesRead", refresh);
            socket.off("connect", refresh);
            releaseChat(token, socket);
        };
    }, [token, userId, dispatch]);

    return token && userId && snapshot.userId === userId ? snapshot.count : 0;
}
