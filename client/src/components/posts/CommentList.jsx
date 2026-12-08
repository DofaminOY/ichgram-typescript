import { useState } from "react";
import { useNow } from "../../hooks/useNow";
import { groupCommentThreads } from "../../lib/commentThreads";
import { CommentItem } from "./CommentItem";
import styles from "./CommentList.module.css";

/** Обновляет время и доступность Edit без перезагрузки комментариев. */
export function CommentList({
    comments,
    currentUserId,
    loading,
    loadingMore,
    hasMore,
    error,
    onLoadMore,
    onRetry,
    onEdit,
    onDelete,
    onReply,
    replyDisabled,
    onToggleLike,
    focusCommentId,
}) {
    const now = useNow(1000);
    const threads = groupCommentThreads(comments);
    const [collapsed, setCollapsed] = useState(() => new Set());

    function setThreadExpanded(id, expanded) {
        setCollapsed((current) => {
            const next = new Set(current);
            if (expanded) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    function item(comment, threadId) {
        return (
            <CommentItem
                comment={comment}
                currentUserId={currentUserId}
                now={now}
                onEdit={onEdit}
                onDelete={onDelete}
                onReply={
                    onReply
                        ? (selected) => {
                              setThreadExpanded(threadId, true);
                              onReply(selected);
                          }
                        : undefined
                }
                replyDisabled={replyDisabled}
                onToggleLike={onToggleLike}
                focused={focusCommentId === comment.id}
            />
        );
    }

    return (
        <div className={styles.root}>
            {loading && (
                <p className={styles.status} role="status">
                    Loading comments...
                </p>
            )}
            {!loading && comments.length === 0 && !error && (
                <p className={styles.status}>No comments yet. Be the first!</p>
            )}
            {comments.length > 0 && (
                <ul className={styles.list}>
                    {threads.map(({ id, root, replies }) => {
                        const expanded = !collapsed.has(id);
                        return (
                            <li key={id} className={styles.thread}>
                                {root ? (
                                    item(root, id)
                                ) : (
                                    <p className={styles.status}>Original comment unavailable.</p>
                                )}
                                {replies.length > 0 && (
                                    <>
                                        <button
                                            type="button"
                                            className={styles.threadToggle}
                                            aria-expanded={expanded}
                                            disabled={replyDisabled}
                                            onClick={() => setThreadExpanded(id, !expanded)}
                                        >
                                            {expanded
                                                ? "Hide replies"
                                                : `View replies (${replies.length})`}
                                        </button>
                                        <ul
                                            className={styles.replies}
                                            hidden={!expanded}
                                            aria-label={
                                                root?.author
                                                    ? `Replies to @${root.author.username}`
                                                    : "Replies"
                                            }
                                        >
                                            {replies.map((reply) => (
                                                <li key={reply.id}>{item(reply, id)}</li>
                                            ))}
                                        </ul>
                                    </>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
            {error && (
                <div className={styles.feedback} role="alert">
                    <p>{error}</p>
                    <button type="button" className={styles.linkButton} onClick={onRetry}>
                        Try again
                    </button>
                </div>
            )}
            {!loading && hasMore && !error && (
                <button
                    type="button"
                    className={styles.linkButton}
                    onClick={onLoadMore}
                    disabled={loadingMore}
                >
                    {loadingMore ? "Loading..." : "Load more comments"}
                </button>
            )}
        </div>
    );
}
