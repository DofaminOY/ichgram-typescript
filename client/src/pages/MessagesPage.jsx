import { useViewState } from "../store/useViewState";
import { messagesSlice } from "../store/viewSlices";
import { useRef } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useSelector } from "react-redux";
import { selectMessagesCanRead } from "../store/navigationSlice";
import { ConversationList } from "../components/messages/ConversationList";
import { MessageList } from "../components/messages/MessageList";
import { MessageComposer } from "../components/messages/MessageComposer";
import { ConversationActions } from "../components/messages/ConversationActions";
import { Avatar } from "../components/ui/Avatar";
import { useAuth } from "../hooks/useAuth";
import { useReadMessages } from "../hooks/useReadMessages";
import { useConversations } from "../hooks/messages/useConversations";
import { useConversationHistory } from "../hooks/messages/useConversationHistory";
import { useMessageSocket } from "../hooks/messages/useMessageSocket";
import { useMessageSearch } from "../hooks/messages/useMessageSearch";
import styles from "./MessagesPage.module.css";

/** Главная страница личных сообщений с REST-историей и Socket.io-доставкой. */
export function MessagesPage() {
    const { token, user } = useAuth();
    const { userId: selectedUserId = null } = useParams();
    const navigate = useNavigate();
    const messagesCanRead = useSelector(selectMessagesCanRead);
    const socketRef = useRef(null);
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
    const historyKey = `${token}:${selectedUserId}`;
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

    const { currentDialogs, refreshDialogs, removeDialog, loadMoreDialogs } = useConversations({
        token,
        connectionRevision,
        socketRef,
        dialogs,
        setDialogs,
    });
    const { reloadHistory, clearHistory, loadOlderMessages } = useConversationHistory({
        token,
        selectedUserId,
        connectionRevision,
        historyRefresh,
        socketRef,
        currentHistory,
        historyKey,
        setHistory,
        setHistoryRefresh,
    });
    const { send, deleteConversation } = useMessageSocket({
        token,
        userId: user?.id,
        selectedUserId,
        socketRef,
        navigate,
        refreshDialogs,
        reloadHistory,
        removeDialog,
        clearHistory,
        setConnected,
        setConnectionRevision,
    });
    const { results, changeSearchTerm } = useMessageSearch({
        token,
        searchTerm,
        search,
        setSearchTerm,
        setSearch,
    });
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
                        onChange={(event) => changeSearchTerm(event.target.value)}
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
                                        changeSearchTerm("");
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
                            {selectedUser && (
                                <span className={styles.desktopPeerAvatar}>
                                    <Avatar src={selectedUser.profileImage} size={44} decorative />
                                </span>
                            )}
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
                                {currentHistory.user && (
                                    <section
                                        className={styles.peerSummary}
                                        aria-label="Conversation profile"
                                    >
                                        <Avatar
                                            src={currentHistory.user.profileImage}
                                            size={96}
                                            decorative
                                        />
                                        <strong>{currentHistory.user.username}</strong>
                                        <span>{currentHistory.user.username} · ICHgram</span>
                                        <Link to={`/profile/${currentHistory.user.id}`}>
                                            View profile
                                        </Link>
                                    </section>
                                )}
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
                                    currentUser={user}
                                    peer={currentHistory.user}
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
