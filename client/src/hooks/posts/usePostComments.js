import { useEffect, useRef } from "react";
import { commentsApi } from "../../api/commentsApi";

const COMMENTS_PAGE_SIZE = 20;

/** Сохраняет хронологический порядок после дозагрузки и нового комментария. */
function sortComments(items) {
    return [...items].sort((first, second) => {
        const diff = new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime();
        return diff || first.id.localeCompare(second.id);
    });
}

/** Загружает комментарии и управляет их изменениями в рамках одной карточки. */
export function usePostComments({ post, detail, token, onPostUpdate, view, actions }) {
    const {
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
    } = view;
    const {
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
    } = actions;
    const deletedCommentIds = useRef(new Set());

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

    function selectReply(comment) {
        setReplyTarget(comment);
        setSubmitError("");
    }

    function cancelReply() {
        setReplyTarget(null);
        setSubmitError("");
    }

    return {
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
        selectReply,
        cancelReply,
    };
}
