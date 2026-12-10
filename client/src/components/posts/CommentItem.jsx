import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { canEditComment } from "../../lib/commentEditWindow";
import { formatExactDateTime, formatRelativeTime } from "../../lib/formatRelativeTime";
import { CommentLikeButton } from "./CommentLikeButton";
import styles from "./CommentList.module.css";

const MAX_COMMENT_LENGTH = 1000;

/** Показывает комментарий и разрешённые его автору действия. */
export function CommentItem({
    comment,
    currentUserId,
    now,
    onEdit,
    onDelete,
    onReply,
    replyDisabled,
    onToggleLike,
    focused,
}) {
    const itemRef = useRef(null);
    useEffect(() => {
        if (!focused) return;
        itemRef.current?.scrollIntoView?.({ block: "nearest" });
        itemRef.current?.focus({ preventScroll: true });
    }, [focused]);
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
        <div ref={itemRef} tabIndex={focused ? -1 : undefined} className={styles.item}>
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
                {onToggleLike && (
                    <CommentLikeButton
                        comment={comment}
                        onToggle={onToggleLike}
                        disabled={!currentUserId || busy}
                    />
                )}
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
