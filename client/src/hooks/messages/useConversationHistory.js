import { useCallback, useEffect, useRef } from "react";
import { messagesApi } from "../../api/messagesApi";

const MESSAGES_PER_PAGE = 30;

/** Добавляет новые сообщения без повторов, сохраняя порядок по времени и ID. */
function mergeMessages(previous, incoming) {
    const byId = new Map(previous.map((item) => [item.id, item]));
    for (const message of incoming) byId.set(message.id, message);
    return [...byId.values()].sort((left, right) => {
        const diff = new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
        return diff || left.id.localeCompare(right.id);
    });
}

/** Управляет снимком истории, пагинацией и защитой от устаревших ответов. */
export function useConversationHistory({
    token,
    selectedUserId,
    connectionRevision,
    historyRefresh,
    socketRef,
    currentHistory,
    historyKey,
    setHistory,
    setHistoryRefresh,
}) {
    const historyRequest = useRef(0);

    useEffect(() => {
        if (!selectedUserId) return;
        let active = true;
        const key = `${token}:${selectedUserId}`;
        function loadHistory() {
            const request = ++historyRequest.current;
            messagesApi
                .getHistory(selectedUserId, 1, MESSAGES_PER_PAGE, token)
                .then((result) => {
                    if (!active || request !== historyRequest.current) return;
                    // Ответ сервера заменяет снимок: объединение вернуло бы удалённые записи.
                    setHistory({
                        key,
                        peerId: selectedUserId,
                        items: result.messages,
                        page: 1,
                        hasMore: result.messages.length === MESSAGES_PER_PAGE,
                        user: result.user,
                        error: "",
                        loadingMore: false,
                    });
                })
                .catch((cause) => {
                    if (!active || request !== historyRequest.current) return;
                    setHistory((previous) =>
                        previous.key === key
                            ? {
                                  ...previous,
                                  items: [],
                                  page: 1,
                                  hasMore: false,
                                  loadingMore: false,
                                  error: cause.message || "Could not load messages.",
                              }
                            : {
                                  key,
                                  peerId: selectedUserId,
                                  items: [],
                                  page: 1,
                                  hasMore: false,
                                  user: null,
                                  error: cause.message || "Could not load messages.",
                                  loadingMore: false,
                              },
                    );
                });
        }
        function onVisible() {
            if (document.visibilityState === "visible") loadHistory();
        }
        loadHistory();
        window.addEventListener("focus", onVisible);
        document.addEventListener("visibilitychange", onVisible);
        const timer = setInterval(() => {
            if (!socketRef.current?.connected) onVisible();
        }, 30000);
        return () => {
            active = false;
            historyRequest.current += 1;
            clearInterval(timer);
            window.removeEventListener("focus", onVisible);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [selectedUserId, token, connectionRevision, historyRefresh, setHistory, socketRef]);

    const reloadHistory = useCallback(() => {
        historyRequest.current += 1;
        setHistoryRefresh((previous) => previous + 1);
    }, [setHistoryRefresh]);

    const clearHistory = useCallback(
        (peerId) => {
            setHistory((previous) =>
                previous.key === `${token}:${peerId}`
                    ? {
                          ...previous,
                          items: [],
                          page: 1,
                          hasMore: false,
                          loadingMore: false,
                          error: "",
                      }
                    : previous,
            );
        },
        [token, setHistory],
    );

    async function loadOlderMessages() {
        if (!currentHistory?.hasMore || currentHistory.loadingMore || !selectedUserId) return;
        const nextPage = currentHistory.page + 1;
        const request = historyRequest.current;
        setHistory((previous) => ({ ...previous, loadingMore: true }));
        try {
            const result = await messagesApi.getHistory(
                selectedUserId,
                nextPage,
                MESSAGES_PER_PAGE,
                token,
            );
            if (request !== historyRequest.current) return;
            setHistory((previous) =>
                previous.key === historyKey
                    ? {
                          ...previous,
                          page: nextPage,
                          loadingMore: false,
                          hasMore: result.messages.length === MESSAGES_PER_PAGE,
                          items: mergeMessages(previous.items, result.messages),
                      }
                    : previous,
            );
        } catch (cause) {
            if (request !== historyRequest.current) return;
            setHistory((previous) =>
                previous.key === historyKey
                    ? { ...previous, loadingMore: false, error: cause.message }
                    : previous,
            );
        }
    }

    return { reloadHistory, clearHistory, loadOlderMessages };
}
