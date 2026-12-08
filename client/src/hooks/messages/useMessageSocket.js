import { useEffect } from "react";
import { messagesApi } from "../../api/messagesApi";
import { connectChat, releaseChat, MESSAGES_READ_EVENT } from "../../lib/socketClient";

const CONVERSATION_DELETED_EVENT = "ichgram:conversation-deleted";
const HISTORY_CHANGED_EVENT = "ichgram:history-changed";

/** Подписки чата, сигналы обновления и отправка с резервным REST-запросом. */
export function useMessageSocket({
    token,
    userId,
    selectedUserId,
    socketRef,
    navigate,
    refreshDialogs,
    reloadHistory,
    removeDialog,
    clearHistory,
    setConnected,
    setConnectionRevision,
}) {
    useEffect(() => {
        if (!token || !userId) return;
        const socket = connectChat(token);
        socketRef.current = socket;
        let active = true;
        const onConnect = () => {
            if (!active) return;
            setConnected(true);
            setConnectionRevision((previous) => previous + 1);
        };
        const onDisconnect = () => setConnected(false);
        const onConnectError = () => setConnected(false);
        const onReceive = (message) => {
            const peerId = message.senderId === userId ? message.recipientId : message.senderId;
            if (peerId === selectedUserId) reloadHistory();
            // Сокет — сигнал перечитать видимую историю, а не источник устаревших копий.
            refreshDialogs(token);
        };
        function onDeleted({ peerId }) {
            if (!peerId) return;
            removeDialog(peerId);
            clearHistory(peerId);
            if (peerId === selectedUserId) reloadHistory();
            refreshDialogs(token);
        }
        function onLocalDeleted(event) {
            if (event.detail?.userId !== userId) return;
            onDeleted(event.detail);
            if (event.detail.peerId === selectedUserId) navigate("/messages");
        }
        function onLocalHistoryChanged(event) {
            if (event.detail?.userId !== userId) return;
            if (event.detail.peerId === selectedUserId) reloadHistory();
            refreshDialogs(token);
        }
        socket.on("connect", onConnect);
        socket.on("disconnect", onDisconnect);
        socket.on("connect_error", onConnectError);
        socket.on("receiveMessage", onReceive);
        socket.on("conversationDeleted", onDeleted);
        window.addEventListener(CONVERSATION_DELETED_EVENT, onLocalDeleted);
        window.addEventListener(HISTORY_CHANGED_EVENT, onLocalHistoryChanged);
        // Сокет оболочки может быть уже подключён при входе в Messages.
        queueMicrotask(() => {
            if (!active) return;
            if (socket.connected) setConnected(true);
            else setConnected(false);
        });
        return () => {
            active = false;
            socket.off("connect", onConnect);
            socket.off("disconnect", onDisconnect);
            socket.off("connect_error", onConnectError);
            socket.off("receiveMessage", onReceive);
            socket.off("conversationDeleted", onDeleted);
            window.removeEventListener(CONVERSATION_DELETED_EVENT, onLocalDeleted);
            window.removeEventListener(HISTORY_CHANGED_EVENT, onLocalHistoryChanged);
            releaseChat(token, socket);
            if (socketRef.current === socket) socketRef.current = null;
        };
    }, [
        token,
        userId,
        selectedUserId,
        socketRef,
        refreshDialogs,
        navigate,
        reloadHistory,
        setConnected,
        setConnectionRevision,
        removeDialog,
        clearHistory,
    ]);

    /** Через Socket.io ждём подтверждение, при разрыве используем тот же ID через REST. */
    async function send(text) {
        if (!selectedUserId) return;
        const clientMessageId = crypto.randomUUID();
        const payload = { recipientId: selectedUserId, text, clientMessageId };
        const socket = socketRef.current;
        if (socket?.connected) {
            try {
                const reply = await new Promise((resolve, reject) => {
                    socket.timeout(8000).emit("sendMessage", payload, (error, response) => {
                        if (error) reject(error);
                        else resolve(response);
                    });
                });
                if (!reply?.ok) {
                    const rejectError = new Error(
                        reply?.error?.message || "Could not send message.",
                    );
                    rejectError.name = "MessageRejectedError";
                    throw rejectError;
                }
            } catch (cause) {
                // Ошибка подтверждения сокета допускает REST-повтор с тем же ID.
                // Ошибка валидации сервера передаётся пользователю без повторной отправки.
                if (cause?.name === "MessageRejectedError") throw cause;
                await messagesApi.send(selectedUserId, text, clientMessageId, token);
            }
        } else {
            await messagesApi.send(selectedUserId, text, clientMessageId, token);
        }
        window.dispatchEvent(
            new CustomEvent(HISTORY_CHANGED_EVENT, {
                detail: { userId, peerId: selectedUserId },
            }),
        );
    }

    async function deleteConversation(scope) {
        await messagesApi.deleteConversation(selectedUserId, scope, token);
        window.dispatchEvent(
            new CustomEvent(CONVERSATION_DELETED_EVENT, {
                detail: { userId, peerId: selectedUserId },
            }),
        );
        window.dispatchEvent(new Event(MESSAGES_READ_EVENT));
    }

    return { send, deleteConversation };
}
