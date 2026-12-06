import { useState } from "react";
import { Link } from "react-router";
import { canEditComment } from "../../lib/commentEditWindow";
import { formatExactDateTime, formatRelativeTime } from "../../lib/formatRelativeTime";
import { useNow } from "../../hooks/useNow";
import styles from "./CommentList.module.css";
import { groupCommentThreads } from "../../lib/commentThreads";

const MAX_COMMENT_LENGTH = 1000;

/** Показывает комментарий и разрешённые его автору действия. */
function CommentItem({ comment, currentUserId, now, onEdit, onDelete, onReply, replyDisabled }) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(comment.text);
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState("");
    const isOwner = Boolean(currentUserId && comment.author?.id === currentUserId);
    const canEdit = isOwner && canEditComment(comment.createdAt, now);
    const length = Array.from(draft.trim()).length;
    const changed = draft.trim() !== comment.text;
    const canSave = canEdit && !busy && changed && length > 0 && length <= MAX_COMMENT_LENGTH;
    const createdTime = formatRelativeTime(comment.createdAt, now);
    const exactCreated = formatExactDateTime(comment.createdAt);
    const editedTime = formatRelativeTime(comment.editedAt, now);
    const exactEdited = formatExactDateTime(comment.editedAt);

    /** Включает редактирование только в разрешённое десятиминутное окно. */
    function startEditing() {
        if (!canEdit) return;
        setDraft(comment.text);
        setActionError("");
        setEditing(true);
    }

    /** Отменяет изменение текста без запроса к API. */
    function cancelEditing() {
        setDraft(comment.text);
        setActionError("");
        setEditing(false);
    }

    /** Сохраняет правку только после подтверждения сервера. */
    async function saveEditing(event) {
        event.preventDefault();
        if (!canSave || !canEditComment(comment.createdAt)) return;
        setBusy(true);
        setActionError("");
        try {
            await onEdit(comment.id, draft.trim());
            setEditing(false);
        } catch (cause) {
            setActionError(cause.message || "Could not edit the comment.");
        } finally {
            setBusy(false);
        }
    }

    /** Удаление остаётся доступным после истечения срока редактирования. */
    async function removeComment() {
        if (busy || !isOwner || !window.confirm("Delete this comment?")) return;
        setBusy(true);
        setActionError("");
        try {
            await onDelete(comment.id);
        } catch (cause) {
            setActionError(cause.message || "Could not delete the comment.");
            setBusy(false);
        }
    }

    return (
        <div className={styles.item}>
            <div className={styles.body}>
                {comment.author ? (
                    <Link className={styles.author} to={`/profile/${comment.author.id}`}>
                        @{comment.author.username}
                    </Link>
                ) : (
                    <span className={styles.author}>Deleted user</span>
                )}
                {(!editing || !canEdit) && (
                    <>
                        {" "}
                        {comment.parentCommentId &&
                            (comment.replyTo ? (
                                <Link
                                    className={styles.mention}
                                    to={`/profile/${comment.replyTo.id}`}
                                >
                                    @{comment.replyTo.username}
                                </Link>
                            ) : (
                                <span className={styles.mention}>Deleted user</span>
                            ))}
                        {comment.parentCommentId && " "}
                        <span className={styles.text}>{comment.text}</span>
                    </>
                )}
            </div>
            {editing && canEdit && (
                <form className={styles.editForm} onSubmit={saveEditing}>
                    <textarea
                        className={styles.editInput}
                        aria-label="Edit comment"
                        value={draft}
                        onChange={(event) => {
                            if (Array.from(event.target.value).length <= MAX_COMMENT_LENGTH) {
                                setDraft(event.target.value);
                            }
                        }}
                        disabled={busy}
                        rows={2}
                    />
                    <div className={styles.editActions}>
                        <span className={styles.counter}>
                            {length} / {MAX_COMMENT_LENGTH}
                        </span>
                        <button type="submit" className={styles.linkButton} disabled={!canSave}>
                            {busy ? "Saving..." : "Save"}
                        </button>
                        <button
                            type="button"
                            className={styles.linkButton}
                            onClick={cancelEditing}
                            disabled={busy}
                        >
                            Cancel
                        </button>
                    </div>
                </form>
            )}
            <div className={styles.meta}>
                {createdTime && (
                    <time
                        dateTime={comment.createdAt}
                        title={exactCreated}
                        aria-label={`Posted ${exactCreated}`}
                    >
                        {createdTime}
                    </time>
                )}
                {editedTime && (
                    <span className={styles.edited}>
                        · Edited{" "}
                        <time
                            dateTime={comment.editedAt}
                            title={exactEdited}
                            aria-label={`Edited ${exactEdited}`}
                        >
                            {editedTime}
                        </time>
                    </span>
                )}
                {currentUserId && comment.author && onReply && !(editing && canEdit) && (
                    <button
                        type="button"
                        className={styles.replyButton}
                        disabled={busy || replyDisabled}
                        aria-label={`Reply to @${comment.author.username}`}
                        onClick={() => onReply(comment)}
                    >
                        Reply
                    </button>
                )}
                {isOwner && !(editing && canEdit) && (
                    <span className={styles.controls}>
                        {canEdit && (
                            <button
                                type="button"
                                className={styles.linkButton}
                                onClick={startEditing}
                                disabled={busy}
                            >
                                Edit
                            </button>
                        )}
                        <button
                            type="button"
                            className={styles.deleteButton}
                            onClick={removeComment}
                            disabled={busy}
                        >
                            {busy ? "Deleting..." : "Delete"}
                        </button>
                    </span>
                )}
            </div>
            {actionError && (
                <p className={styles.feedback} role="alert">
                    {actionError}
                </p>
            )}
        </div>
    );
}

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
