import { useViewState } from "../../store/useViewState";
import { commentsSlice } from "../../store/viewSlices";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { commentsApi } from "../../api/commentsApi";
import { likesApi } from "../../api/likesApi";
import { postsApi } from "../../api/postsApi";
import { useAuth } from "../../hooks/useAuth";
import { formatExactDateTime, formatRelativeTime } from "../../lib/formatRelativeTime";
import { useNow } from "../../hooks/useNow";
import { CommentForm } from "./CommentForm";
import { CommentList } from "./CommentList";
import { PostEditorDialog } from "./PostEditorDialog";
import { PostActionsDialog } from "./PostActionsDialog";
import { Icon } from "../ui/Icon";
import styles from "./PostCard.module.css";

const COMMENTS_PAGE_SIZE = 20;

/** Сохраняет хронологический порядок после дозагрузки и нового комментария. */
function sortComments(items) {
    return [...items].sort((first, second) => {
        const diff = new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime();
        return diff || first.id.localeCompare(second.id);
    });
}

/** Показывает публикацию и подключает лайки и комментарии к API. */
export function PostCard({ post, onPostUpdate, onPostDelete, detail = false, onNavigate }) {
    const { token, user } = useAuth();
    const [
        {
            likePending,
            likeError,
            commentsOpen,
            comments,
            commentsPage,
            commentsCursor,
            replyTarget,
            commentsHasMore,
            commentsLoading,
            commentsError,
            sendingComment,
            submitError,
            deletingPost,
            deleteError,
        },
        {
            setLikePending,
            setLikeError,
            setCommentsOpen,
            setComments,
            setCommentsPage,
            setCommentsCursor,
            setReplyTarget,
            setCommentsHasMore,
            setCommentsLoading,
            setCommentsError,
            setSendingComment,
            setSubmitError,
            setDeletingPost,
            setDeleteError,
        },
    ] = useViewState(commentsSlice, () => ({
        commentsOpen: detail,
        commentsLoading: detail && Boolean(token),
    }));
    const deletedCommentIds = useRef(new Set());
    const [postActionsOpen, setPostActionsOpen] = useState(false);
    const [editingPost, setEditingPost] = useState(false);

    const now = useNow(30_000);
    const author = post.author;
    const isOwner = Boolean(post.isOwner && user?.id === author.id);
    const publishedAt = formatRelativeTime(post.createdAt, now);
    const exactPublishedAt = formatExactDateTime(post.createdAt);

    /** В подробном режиме сразу загружает комментарии. */
    useEffect(() => {
        if (!detail || !token) return undefined;
        let active = true;
        commentsApi
            .getComments(post.id, 1, COMMENTS_PAGE_SIZE, token)
            .then((result) => {
                if (!active) return;
                setComments(
                    sortComments(
                        result.comments.filter((item) => !deletedCommentIds.current.has(item.id)),
                    ),
                );
                setCommentsPage(1);
                setCommentsHasMore(result.hasMore ?? result.comments.length === COMMENTS_PAGE_SIZE);
                setCommentsCursor(result.nextCursor ?? null);
                setCommentsError("");
            })
            .catch((cause) => {
                if (active) setCommentsError(cause.message || "Could not load comments.");
            })
            .finally(() => {
                if (active) setCommentsLoading(false);
            });
        return () => {
            active = false;
        };
    }, [
        detail,
        post.id,
        token,
        setComments,
        setCommentsPage,
        setCommentsCursor,
        setCommentsHasMore,
        setCommentsLoading,
        setCommentsError,
    ]);

    /** Получает подтверждённые сервером состояние и количество лайков. */
    async function toggleLike() {
        if (!token || likePending) return;
        setLikePending(true);
        setLikeError("");
        try {
            const result = await likesApi.setLike(post.id, !post.isLiked, token);
            onPostUpdate(post.id, {
                isLiked: result.isLiked,
                likesCount: result.likesCount,
            });
        } catch (cause) {
            setLikeError(cause.message || "Could not update the like.");
        } finally {
            setLikePending(false);
        }
    }

    /** Загружает страницу комментариев и не добавляет повторы. */
    async function loadComments(page) {
        if (!token || commentsLoading) return;
        setCommentsLoading(true);
        setCommentsError("");
        try {
            const result = await commentsApi.getComments(
                post.id,
                page,
                COMMENTS_PAGE_SIZE,
                token,
                page === 1 ? null : commentsCursor,
            );
            setComments((current) => {
                const initial = page === 1 ? [] : current;
                const known = new Set(initial.map((item) => item.id));
                return sortComments([
                    ...initial,
                    ...result.comments.filter(
                        (item) => !known.has(item.id) && !deletedCommentIds.current.has(item.id),
                    ),
                ]);
            });
            setCommentsPage(page);
            setCommentsHasMore(result.hasMore ?? result.comments.length === COMMENTS_PAGE_SIZE);
            setCommentsCursor(result.nextCursor ?? null);
        } catch (cause) {
            setCommentsError(cause.message || "Could not load comments.");
        } finally {
            setCommentsLoading(false);
        }
    }

    /** Открывает список по запросу пользователя, без лишнего фонового запроса. */
    function toggleComments() {
        const willOpen = !commentsOpen;
        setCommentsOpen(willOpen);
        if (willOpen && commentsPage === 0) {
            void loadComments(1);
        }
    }

    /** Создаёт комментарий и обновляет счётчик только после ответа сервера. */
    async function submitComment(text) {
        if (!token || sendingComment) return false;
        setSendingComment(true);
        setSubmitError("");
        try {
            const result = replyTarget
                ? await commentsApi.createComment(post.id, text, token, replyTarget.id)
                : await commentsApi.createComment(post.id, text, token);
            setComments((current) =>
                current.some((item) => item.id === result.comment.id)
                    ? current
                    : sortComments([...current, result.comment]),
            );
            onPostUpdate(post.id, (current) => ({ commentsCount: current.commentsCount + 1 }));
            setReplyTarget(null);
            return true;
        } catch (cause) {
            setSubmitError(cause.message || "Could not post the comment.");
            return false;
        } finally {
            setSendingComment(false);
        }
    }

    /** Обновляет только свой комментарий после подтверждения сервером. */
    async function editComment(commentId, text) {
        const result = await commentsApi.editComment(post.id, commentId, text, token);
        setComments((current) =>
            current.map((item) => (item.id === commentId ? result.comment : item)),
        );
    }

    /** Удаляет свой комментарий и синхронно обновляет счётчик поста. */
    async function deleteComment(commentId) {
        await commentsApi.deleteComment(post.id, commentId, token);
        deletedCommentIds.current.add(commentId);
        setComments((current) => current.filter((item) => item.id !== commentId));
        setReplyTarget((target) => (target?.id === commentId ? null : target));
        onPostUpdate(post.id, (current) => ({
            commentsCount: Math.max(0, current.commentsCount - 1),
        }));
    }

    /** Удаляет пост через существующий защищённый серверный маршрут. */
    async function deleteOwnPost() {
        if (!token || !isOwner || deletingPost) return;
        setDeletingPost(true);
        setDeleteError("");
        try {
            await postsApi.deletePost(post.id, token);
            onPostDelete(post.id);
        } catch (cause) {
            setDeleteError(cause.message || "Could not delete the post.");
        } finally {
            setDeletingPost(false);
        }
    }

    return (
        <article className={`${styles.card} ${detail ? styles.detail : ""}`}>
            <header className={styles.header}>
                <div className={styles.headerLeft}>
                    <Link className={styles.author} to={`/profile/${author.id}`}>
                        {author.profileImage ? (
                            <img className={styles.avatar} src={author.profileImage} alt="" />
                        ) : (
                            <span className={styles.avatarFallback} aria-hidden="true">
                                {author.username.charAt(0).toUpperCase()}
                            </span>
                        )}
                        <span>@{author.username}</span>
                    </Link>
                    {publishedAt && (
                        <time
                            dateTime={post.createdAt}
                            className={styles.date}
                            title={exactPublishedAt}
                            aria-label={`Published ${exactPublishedAt}`}
                        >
                            {publishedAt}
                        </time>
                    )}
                </div>
                <div className={styles.headerRight}>
                    <button
                        className={styles.menuButton}
                        type="button"
                        aria-label={isOwner ? "Actions for my post" : "Post actions"}
                        title="Post actions"
                        onClick={() => {
                            setDeleteError("");
                            setPostActionsOpen(true);
                        }}
                    >
                        <Icon name="more" />
                    </button>
                </div>
            </header>

            {/* В ленте открываем полную фотографию по постоянному адресу публикации. */}
            {detail ? (
                <div className={styles.media}>
                    <img
                        className={styles.photo}
                        src={post.image}
                        alt={post.caption?.trim() || `Post by @${author.username}`}
                        decoding="async"
                    />
                </div>
            ) : (
                <Link
                    className={`${styles.media} ${styles.mediaLink}`}
                    to={`/posts/${post.id}`}
                    aria-label={`Open full photo by @${author.username}`}
                >
                    <img
                        className={styles.photo}
                        src={post.image}
                        alt={post.caption?.trim() || `Post by @${author.username}`}
                        loading="lazy"
                        decoding="async"
                    />
                </Link>
            )}

            <div className={styles.content}>
                <div className={styles.actions}>
                    <button
                        type="button"
                        className={`${styles.action} ${post.isLiked ? styles.liked : ""}`}
                        onClick={toggleLike}
                        disabled={likePending || !token}
                        aria-pressed={Boolean(post.isLiked)}
                        aria-label={post.isLiked ? "Unlike" : "Like this post"}
                        title={post.isLiked ? "Unlike" : "Like"}
                    >
                        <Icon name={post.isLiked ? "post-heart-filled" : "post-heart"} />
                    </button>
                    <button
                        className={styles.action}
                        type="button"
                        onClick={
                            detail
                                ? () =>
                                      document
                                          .getElementById(`post-comments-${post.id}`)
                                          ?.querySelector("textarea")
                                          ?.focus()
                                : toggleComments
                        }
                        aria-expanded={commentsOpen}
                        aria-controls={`post-comments-${post.id}`}
                        aria-label={
                            detail
                                ? "Add comment"
                                : commentsOpen
                                  ? "Hide comments"
                                  : "View comments"
                        }
                    >
                        <Icon name="comment" />
                        <span className={styles.actionText}>Comments</span>
                    </button>
                </div>
                {likeError && (
                    <p className={styles.error} role="alert">
                        {likeError}
                    </p>
                )}
                <p className={styles.counts}>
                    <span>
                        {post.likesCount} {post.likesCount === 1 ? "like" : "likes"}
                    </span>
                    <span>
                        {post.commentsCount} {post.commentsCount === 1 ? "comment" : "comments"}
                    </span>
                </p>
                {post.caption && (
                    <p className={styles.caption}>
                        <Link to={`/profile/${author.id}`} className={styles.captionAuthor}>
                            {author.username}
                        </Link>{" "}
                        {post.caption}
                    </p>
                )}
                {commentsOpen && (
                    <section
                        id={`post-comments-${post.id}`}
                        className={styles.comments}
                        aria-label="Post comments"
                    >
                        <div className={styles.commentList}>
                            <CommentList
                                comments={comments}
                                currentUserId={user?.id}
                                onEdit={editComment}
                                onDelete={deleteComment}
                                onReply={(comment) => {
                                    setReplyTarget(comment);
                                    setSubmitError("");
                                }}
                                replyDisabled={sendingComment || !token}
                                loading={commentsLoading && commentsPage === 0}
                                loadingMore={commentsLoading && commentsPage > 0}
                                hasMore={commentsHasMore}
                                error={commentsError}
                                onLoadMore={() => loadComments(commentsPage + 1)}
                                onRetry={() => loadComments(commentsPage + 1)}
                            />
                        </div>
                        <div className={styles.commentComposer}>
                            <CommentForm
                                onSubmit={submitComment}
                                replyTarget={replyTarget}
                                onCancelReply={() => {
                                    setReplyTarget(null);
                                    setSubmitError("");
                                }}
                                disabled={
                                    sendingComment ||
                                    (commentsLoading && commentsPage === 0) ||
                                    !token
                                }
                            />
                            {submitError && (
                                <p className={styles.error} role="alert">
                                    {submitError}
                                </p>
                            )}
                        </div>
                    </section>
                )}
            </div>
            {postActionsOpen && (
                <PostActionsDialog
                    postId={post.id}
                    isOwner={isOwner}
                    onEdit={() => {
                        setPostActionsOpen(false);
                        setEditingPost(true);
                    }}
                    onClose={() => {
                        if (!deletingPost) setPostActionsOpen(false);
                    }}
                    onNavigate={onNavigate}
                    onDelete={deleteOwnPost}
                    pending={deletingPost}
                    error={deleteError}
                />
            )}
            {editingPost && isOwner && (
                <div className={styles.editorOverlay} data-post-child="true">
                    <button
                        type="button"
                        className={styles.editorBackdrop}
                        aria-label="Close editor backdrop"
                        onClick={() => setEditingPost(false)}
                    />
                    <section
                        className={styles.editorDialog}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Edit post"
                    >
                        <PostEditorDialog
                            post={post}
                            onClose={() => setEditingPost(false)}
                            onCreated={(updated) => {
                                onPostUpdate(post.id, updated);
                                setEditingPost(false);
                            }}
                        />
                    </section>
                </div>
            )}
        </article>
    );
}
