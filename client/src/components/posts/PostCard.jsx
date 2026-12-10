import { useEffect, useRef } from "react";
import { useViewState } from "../../store/useViewState";
import { commentsSlice } from "../../store/viewSlices";
import { Link } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { formatExactDateTime, formatRelativeTime } from "../../lib/formatRelativeTime";
import { useNow } from "../../hooks/useNow";
import { usePostLikes } from "../../hooks/posts/usePostLikes";
import { usePostComments } from "../../hooks/posts/usePostComments";
import { usePostActions } from "../../hooks/posts/usePostActions";
import { PostTextPreview } from "./PostTextPreview";
import { PostDetailMedia } from "./PostDetailMedia";
import { CommentLikeButton } from "./CommentLikeButton";
import { CommentForm } from "./CommentForm";
import { CommentList } from "./CommentList";
import { PostEditorDialog } from "./PostEditorDialog";
import { PostActionsDialog } from "./PostActionsDialog";
import { Icon } from "../ui/Icon";
import styles from "./PostCard.module.css";

/** Собирает интерфейс публикации и подключает логику её действий. */
export function PostCard({
    post,
    onPostUpdate,
    onPostDelete,
    detail = false,
    onNavigate,
    onOpenPost,
    focusCommentId,
    focusComposer,
    onDismissPhoto,
}) {
    const { token, user } = useAuth();
    const [view, actions] = useViewState(commentsSlice, () => ({
        commentsOpen: detail,
        commentsLoading: detail && Boolean(token),
    }));
    const now = useNow(30_000);
    const author = post.author;
    const isOwner = Boolean(post.isOwner && user?.id === author.id);
    const publishedAt = formatRelativeTime(post.createdAt, now);
    const exactPublishedAt = formatExactDateTime(post.createdAt);

    const { likePending, likeError, toggleLike } = usePostLikes({
        post,
        token,
        onPostUpdate,
        view,
        actions,
    });
    const {
        commentsOpen,
        comments,
        commentsPage,
        replyTarget,
        commentsHasMore,
        commentsLoading,
        commentsError,
        sendingComment,
        submitError,
        loadComments,
        toggleComments,
        submitComment,
        editComment,
        deleteComment,
        toggleCommentLike,
        selectReply,
        cancelReply,
    } = usePostComments({ post, detail, token, onPostUpdate, view, actions, focusCommentId });
    const {
        postActionsOpen,
        editingPost,
        deletingPost,
        deleteError,
        openActions,
        closeActions,
        openEditor,
        closeEditor,
        completeEdit,
        deleteOwnPost,
    } = usePostActions({ post, token, isOwner, onPostUpdate, onPostDelete, view, actions });

    const composerRef = useRef(null);
    const didFocus = useRef(false);
    useEffect(() => {
        if (focusComposer && !commentsLoading && !didFocus.current) {
            composerRef.current?.querySelector("textarea")?.focus();
            didFocus.current = true;
        }
    }, [focusComposer, commentsLoading]);
    const compact = !detail && Boolean(onOpenPost);
    const preview = post.previewComment;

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
                        onClick={openActions}
                    >
                        <Icon name="more" />
                    </button>
                </div>
            </header>

            {/* В ленте открываем полную фотографию по постоянному адресу публикации. */}
            {detail ? (
                <PostDetailMedia
                    src={post.image}
                    alt={post.caption?.trim() || `Post by @${author.username}`}
                    onDismiss={onDismissPhoto}
                />
            ) : (
                <Link
                    className={`${styles.media} ${styles.mediaLink}`}
                    to={`/posts/${post.id}`}
                    onClick={
                        onOpenPost
                            ? (event) => {
                                  if (
                                      event.button !== 0 ||
                                      event.metaKey ||
                                      event.ctrlKey ||
                                      event.shiftKey ||
                                      event.altKey
                                  )
                                      return;
                                  event.preventDefault();
                                  onOpenPost();
                              }
                            : undefined
                    }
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
                                : compact
                                  ? () => onOpenPost({ focusComposer: true })
                                  : toggleComments
                        }
                        aria-haspopup={compact ? "dialog" : undefined}
                        aria-expanded={compact ? undefined : commentsOpen}
                        aria-controls={compact ? undefined : `post-comments-${post.id}`}
                        aria-label={
                            detail
                                ? "Add comment"
                                : commentsOpen
                                  ? "Hide comments"
                                  : "View comments"
                        }
                    >
                        <Icon name="comment" />
                        {!compact && <span className={styles.actionText}>Comments</span>}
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
                    {!compact && (
                        <span>
                            {post.commentsCount} {post.commentsCount === 1 ? "comment" : "comments"}
                        </span>
                    )}
                </p>
                {compact && post.caption && <PostTextPreview author={author} text={post.caption} />}
                {!compact && post.caption && (
                    <p className={styles.caption}>
                        <Link to={`/profile/${author.id}`} className={styles.captionAuthor}>
                            {author.username}
                        </Link>{" "}
                        {post.caption}
                    </p>
                )}
                {compact && preview && (
                    <div className={styles.commentPreview}>
                        <PostTextPreview
                            key={preview.id}
                            author={preview.author}
                            text={preview.text}
                            onMore={() => onOpenPost({ focusCommentId: preview.id })}
                        />
                        <CommentLikeButton
                            key={`${preview.id}-like`}
                            comment={preview}
                            onToggle={toggleCommentLike}
                            disabled={!token}
                        />
                    </div>
                )}
                {compact && (
                    <button
                        type="button"
                        className={styles.previewLink}
                        onClick={() =>
                            onOpenPost(post.commentsCount ? {} : { focusComposer: true })
                        }
                    >
                        {post.commentsCount === 0
                            ? "Add a comment..."
                            : post.commentsCount === 1
                              ? "View 1 comment"
                              : `View all comments (${post.commentsCount})`}
                    </button>
                )}
                {!compact && commentsOpen && (
                    <section
                        id={`post-comments-${post.id}`}
                        className={styles.comments}
                        aria-label="Post comments"
                    >
                        {focusCommentId &&
                            !commentsLoading &&
                            !comments.some((comment) => comment.id === focusCommentId) && (
                                <p className={styles.previewNotice} role="status">
                                    The selected comment is unavailable. You can still read the
                                    other comments.
                                </p>
                            )}
                        <div className={styles.commentList}>
                            <CommentList
                                comments={comments}
                                currentUserId={user?.id}
                                onEdit={editComment}
                                onDelete={deleteComment}
                                onReply={selectReply}
                                onToggleLike={toggleCommentLike}
                                focusCommentId={focusCommentId}
                                replyDisabled={sendingComment || !token}
                                loading={commentsLoading && commentsPage === 0}
                                loadingMore={commentsLoading && commentsPage > 0}
                                hasMore={commentsHasMore}
                                error={commentsError}
                                onLoadMore={() => loadComments(commentsPage + 1)}
                                onRetry={() => loadComments(commentsPage + 1)}
                            />
                        </div>
                        <div ref={composerRef} className={styles.commentComposer}>
                            <CommentForm
                                onSubmit={submitComment}
                                replyTarget={replyTarget}
                                onCancelReply={cancelReply}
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
                    onEdit={openEditor}
                    onClose={closeActions}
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
                        onClick={closeEditor}
                    />
                    <section
                        className={styles.editorDialog}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Edit post"
                    >
                        <PostEditorDialog
                            post={post}
                            onClose={closeEditor}
                            onCreated={completeEdit}
                        />
                    </section>
                </div>
            )}
        </article>
    );
}
