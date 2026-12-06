import { useViewState } from "../store/useViewState";
import { messagesSlice } from "../store/viewSlices";
import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import { useSelector } from "react-redux";
import { selectMessagesCanRead } from "../store/navigationSlice";
import { messagesApi } from "../api/messagesApi";
import { ConversationList } from "../components/messages/ConversationList";
import { MessageList } from "../components/messages/MessageList";
import { MessageComposer } from "../components/messages/MessageComposer";
import { ConversationActions } from "../components/messages/ConversationActions";
import { useAuth } from "../hooks/useAuth";
import { connectChat, releaseChat, MESSAGES_READ_EVENT } from "../lib/socketClient";
import { useReadMessages } from "../hooks/useReadMessages";
import styles from "./MessagesPage.module.css";

const CONVERSATIONS_PER_PAGE = 20;
const MESSAGES_PER_PAGE = 30;
const CONVERSATION_DELETED_EVENT = "ichgram:conversation-deleted";
const HISTORY_CHANGED_EVENT = "ichgram:history-changed";

/** Добавляет новые сообщения без повторов, сохраняя порядок по времени и ID. */
function mergeMessages(previous, incoming) {
    const byId = new Map(previous.map((item) => [item.id, item]));
    for (const message of incoming) byId.set(message.id, message);
    return [...byId.values()].sort((left, right) => {
        const diff = new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
        return diff || left.id.localeCompare(right.id);
    });
}

/** Главная страница личных сообщений с REST-историей и Socket.io-доставкой. */
export function MessagesPage() {
    const { token, user } = useAuth();
    const { userId: selectedUserId = null } = useParams();
    const navigate = useNavigate();
    const messagesCanRead = useSelector(selectMessagesCanRead);
    const socketRef = useRef(null);
    const dialogsRequest = useRef(0);
    const historyRequest = useRef(0);
    const [
        { historyRefresh, connected, connectionRevision, dialogs, history, searchTerm, search },
        {
            setHistoryRefresh,
            setConnected,
            setConnectionRevision,
            setDialogs,
            setHistory,
            setSearchTerm,
            setSearch,
        },
    ] = useViewState(messagesSlice);
    const dialogsKey = token;
    const historyKey = `${token}:${selectedUserId}`;
    const currentDialogs = dialogs.key === dialogsKey ? dialogs : null;
    const currentHistory = history.key === historyKey ? history : null;
    const latestIncoming = currentHistory?.items.findLast(
        (message) => message.senderId === selectedUserId && message.recipientId === user?.id,
    );
    useReadMessages({
        token,
        peerId: selectedUserId,
        throughMessageId: latestIncoming?.id,
        enabled: messagesCanRead && Boolean(currentHistory?.user),
    });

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
    }, [token, connectionRevision, refreshDialogs]);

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
    }, [selectedUserId, token, connectionRevision, historyRefresh, setHistory]);

    useEffect(() => {
        if (!token || !user?.id) return;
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
        function reloadHistory() {
            historyRequest.current += 1;
            setHistoryRefresh((previous) => previous + 1);
        }
        const onReceive = (message) => {
            const peerId = message.senderId === user.id ? message.recipientId : message.senderId;
            if (peerId === selectedUserId) reloadHistory();
            // Сокет — сигнал перечитать видимую историю, а не источник устаревших копий.
            refreshDialogs(token);
        };
        function onDeleted({ peerId }) {
            if (!peerId) return;
            setDialogs((previous) =>
                previous.key === token
                    ? {
                          ...previous,
                          items: previous.items.filter((item) => item.user.id !== peerId),
                      }
                    : previous,
            );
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
            if (peerId === selectedUserId) reloadHistory();
            refreshDialogs(token);
        }
        function onLocalDeleted(event) {
            if (event.detail?.userId !== user.id) return;
            onDeleted(event.detail);
            if (event.detail.peerId === selectedUserId) navigate("/messages");
        }
        function onLocalHistoryChanged(event) {
            if (event.detail?.userId !== user.id) return;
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
        user?.id,
        selectedUserId,
        refreshDialogs,
        navigate,
        setHistoryRefresh,
        setConnected,
        setConnectionRevision,
        setDialogs,
        setHistory,
    ]);

    useEffect(() => {
        const query = searchTerm.trim();
        if (!query) return;
        let active = true;
        const timeout = setTimeout(() => {
            messagesApi
                .searchUsers(query, token)
                .then((result) => {
                    if (active) setSearch({ query, items: result.users, error: "" });
                })
                .catch((cause) => {
                    if (active) setSearch({ query, items: [], error: cause.message });
                });
        }, 300);
        return () => {
            active = false;
            clearTimeout(timeout);
        };
    }, [searchTerm, token, setSearch]);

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
                detail: { userId: user?.id, peerId: selectedUserId },
            }),
        );
    }

    async function deleteConversation(scope) {
        await messagesApi.deleteConversation(selectedUserId, scope, token);
        window.dispatchEvent(
            new CustomEvent(CONVERSATION_DELETED_EVENT, {
                detail: { userId: user?.id, peerId: selectedUserId },
            }),
        );
        window.dispatchEvent(new Event(MESSAGES_READ_EVENT));
    }

    const results = search.query === searchTerm.trim() ? search.items : [];
    const selectedUser =
        currentHistory?.user ||
        currentDialogs?.items.find((item) => item.user.id === selectedUserId)?.user;

    return (
        <section className={styles.page} aria-label="Direct messages">
            <aside className={styles.sidebar}>
                <div className={styles.heading}>
                    <h1>Messages</h1>
                    <span className={styles.connection}>
                        {connected ? "Live" : "Connecting..."}
                    </span>
                </div>
                <div className={styles.searchWrap}>
                    <label htmlFor="message-contact-search" className={styles.srOnly}>
                        Find a person
                    </label>
                    <input
                        id="message-contact-search"
                        value={searchTerm}
                        className={styles.searchInput}
                        placeholder="Search people..."
                        autoComplete="off"
                        onChange={(event) => {
                            setSearchTerm(event.target.value);
                            setSearch({ query: "", items: [], error: "" });
                        }}
                    />
                </div>
                {searchTerm.trim() ? (
                    <div className={styles.searchResults}>
                        {search.error && search.query === searchTerm.trim() && (
                            <p role="alert">{search.error}</p>
                        )}
                        {results.length === 0 && !search.error && (
                            <p className={styles.empty}>No results yet.</p>
                        )}
                        {results
                            .filter((person) => person.id !== user?.id)
                            .map((person) => (
                                <button
                                    key={person.id}
                                    className={styles.contact}
                                    type="button"
                                    onClick={() => {
                                        setSearchTerm("");
                                        setSearch({ query: "", items: [], error: "" });
                                        navigate(`/messages/${person.id}`);
                                    }}
                                >
                                    <span className={styles.miniAvatar}>
                                        {person.username.charAt(0).toUpperCase()}
                                    </span>
                                    <span>@{person.username}</span>
                                </button>
                            ))}
                    </div>
                ) : (
                    <>
                        {currentDialogs ? (
                            <ConversationList
                                conversations={currentDialogs.items}
                                selectedUserId={selectedUserId}
                                currentUserId={user?.id}
                                onSelect={(id) => navigate(`/messages/${id}`)}
                            />
                        ) : (
                            <p className={styles.empty}>Loading conversations...</p>
                        )}
                        {currentDialogs?.error && (
                            <p className={styles.error} role="alert">
                                {currentDialogs.error}
                            </p>
                        )}
                        {currentDialogs?.hasMore && (
                            <button className={styles.more} type="button" onClick={loadMoreDialogs}>
                                More conversations
                            </button>
                        )}
                    </>
                )}
            </aside>
            <div className={styles.chat}>
                {selectedUserId ? (
                    <>
                        <header className={styles.chatHeader}>
                            <button
                                className={styles.back}
                                type="button"
                                onClick={() => navigate("/messages")}
                                aria-label="Back to conversations"
                            >
                                ‹
                            </button>
                            <strong>
                                {selectedUser ? `@${selectedUser.username}` : "Conversation"}
                            </strong>
                            {selectedUser && (
                                <ConversationActions
                                    key={`${user?.id}:${selectedUserId}`}
                                    username={selectedUser.username}
                                    onDelete={deleteConversation}
                                />
                            )}
                        </header>
                        {currentHistory?.error && (
                            <p className={styles.error} role="alert">
                                {currentHistory.error}
                            </p>
                        )}
                        {currentHistory ? (
                            <div className={styles.scroll}>
                                {currentHistory.hasMore && (
                                    <button
                                        className={styles.more}
                                        type="button"
                                        disabled={currentHistory.loadingMore}
                                        onClick={loadOlderMessages}
                                    >
                                        {currentHistory.loadingMore
                                            ? "Loading..."
                                            : "Load older messages"}
                                    </button>
                                )}
                                <MessageList
                                    messages={currentHistory.items}
                                    currentUserId={user?.id}
                                />
                            </div>
                        ) : (
                            <p className={styles.loading}>Loading messages...</p>
                        )}
                        {currentHistory?.user && (
                            <MessageComposer key={selectedUserId} onSend={send} />
                        )}
                    </>
                ) : (
                    <div className={styles.noSelection}>
                        <div className={styles.chatIcon}>✉</div>
                        <h2>Your messages</h2>
                        <p>Search for someone or select a conversation to start messaging.</p>
                    </div>
                )}
            </div>
        </section>
    );
}
