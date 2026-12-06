import { useEffect } from "react";
import { messagesApi } from "../api/messagesApi";
import { MESSAGES_READ_EVENT } from "../lib/socketClient";

/** Отмечает историю до последнего показанного входящего, не читая новые гонки запросов. */
export function useReadMessages({ token, peerId, throughMessageId, enabled }) {
    useEffect(() => {
        if (!enabled || !token || !peerId || !throughMessageId) return;
        let active = true;
        let running = false;
        let done = false;
        function mark() {
            if (
                !active ||
                running ||
                done ||
                document.visibilityState !== "visible" ||
                !document.hasFocus()
            )
                return;
            running = true;
            messagesApi
                .markRead(peerId, throughMessageId, token)
                .then(() => {
                    done = true;
                    // Даже если пользователь уже вышел из диалога, успешно прочитанное учтено сервером.
                    window.dispatchEvent(new Event(MESSAGES_READ_EVENT));
                })
                .catch(() => {})
                .finally(() => {
                    running = false;
                });
        }
        window.addEventListener("focus", mark);
        document.addEventListener("visibilitychange", mark);
        const timer = setInterval(mark, 10000);
        mark();
        return () => {
            active = false;
            clearInterval(timer);
            window.removeEventListener("focus", mark);
            document.removeEventListener("visibilitychange", mark);
        };
    }, [token, peerId, throughMessageId, enabled]);
}
