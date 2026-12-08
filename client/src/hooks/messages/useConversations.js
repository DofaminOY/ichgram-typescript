import { useCallback, useEffect, useRef } from "react";
import { messagesApi } from "../../api/messagesApi";

const CONVERSATIONS_PER_PAGE = 20;

/** Загружает диалоги, обновляет снимок и управляет пагинацией. */
export function useConversations({ token, connectionRevision, socketRef, dialogs, setDialogs }) {
    const dialogsRequest = useRef(0);
    const currentDialogs = dialogs.key === token ? dialogs : null;

    /** Обновляет диалоги после доставки, переподключения или возврата во вкладку. */
    const refreshDialogs = useCallback(
        (activeToken) => {
            const request = ++dialogsRequest.current;
            messagesApi
                .getConversations(1, CONVERSATIONS_PER_PAGE, activeToken)
                .then((result) => {
                    if (request !== dialogsRequest.current) return;
                    setDialogs({
                        key: activeToken,
                        items: result.conversations,
                        page: 1,
                        hasMore: result.conversations.length === CONVERSATIONS_PER_PAGE,
                        error: "",
                    });
                })
                .catch((cause) => {
                    if (request !== dialogsRequest.current) return;
                    setDialogs((previous) =>
                        previous.key === activeToken
                            ? {
                                  ...previous,
                                  error: cause.message || "Could not load conversations.",
                              }
                            : {
                                  key: activeToken,
                                  items: [],
                                  page: 1,
                                  hasMore: false,
                                  error: cause.message || "Could not load conversations.",
                              },
                    );
                });
        },
        [setDialogs],
    );

    useEffect(() => {
        if (!token) return;
        function onVisible() {
            if (document.visibilityState === "visible") refreshDialogs(token);
        }
        refreshDialogs(token);
        window.addEventListener("focus", onVisible);
        document.addEventListener("visibilitychange", onVisible);
        const timer = setInterval(() => {
            if (!socketRef.current?.connected) onVisible();
        }, 30000);
        return () => {
            dialogsRequest.current += 1;
            clearInterval(timer);
            window.removeEventListener("focus", onVisible);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [token, connectionRevision, refreshDialogs, socketRef]);

    const removeDialog = useCallback(
        (peerId) => {
            setDialogs((previous) =>
                previous.key === token
                    ? {
                          ...previous,
                          items: previous.items.filter((item) => item.user.id !== peerId),
                      }
                    : previous,
            );
        },
        [token, setDialogs],
    );

    async function loadMoreDialogs() {
        if (!currentDialogs?.hasMore) return;
        const nextPage = currentDialogs.page + 1;
        const request = dialogsRequest.current;
        try {
            const result = await messagesApi.getConversations(
                nextPage,
                CONVERSATIONS_PER_PAGE,
                token,
            );
            if (request !== dialogsRequest.current) return;
            setDialogs((previous) =>
                previous.key === token
                    ? {
                          ...previous,
                          page: nextPage,
                          hasMore: result.conversations.length === CONVERSATIONS_PER_PAGE,
                          items: [
                              ...previous.items,
                              ...result.conversations.filter(
                                  (next) =>
                                      !previous.items.some((item) => item.user.id === next.user.id),
                              ),
                          ],
                      }
                    : previous,
            );
        } catch (cause) {
            if (request === dialogsRequest.current)
                setDialogs((previous) => ({ ...previous, error: cause.message }));
        }
    }

    return { currentDialogs, refreshDialogs, removeDialog, loadMoreDialogs };
}
