import { useEffect, useRef } from "react";
import { commentsApi } from "../../api/commentsApi";

const COMMENTS_PAGE_SIZE = 20;
// Последовательность мутаций одного поста общая для ленты и диалога.
const mutationTails = new Map();
function queueMutation(key, work) {
    const previous = mutationTails.get(key) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(work);
    mutationTails.set(key, next);
    const release = () => {
        if (mutationTails.get(key) === next) mutationTails.delete(key);
    };
    void next.then(release, release);
    return next;
}

function summaryPatch(result, fallback = {}) {
    return Object.hasOwn(result, "previewComment")
        ? { previewComment: result.previewComment, commentsCount: result.commentsCount }
        : fallback;
}

/** Сохраняет хронологический порядок после дозагрузки и нового комментария. */
function sortComments(items) {
    return [...items].sort((first, second) => {
        const diff = new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime();
        return diff || first.id.localeCompare(second.id);
    });
}

/** Загружает комментарии и управляет их изменениями в рамках одной карточки. */
export function usePostComments({
    post,
    detail,
    token,
    onPostUpdate,
    view,
    actions,
    focusCommentId,
}) {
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
    const changedComments = useRef(new Map());
    const mutationKey = `${token}:${post.id}`;
    function mergeChanged(items) {
        return items
            .filter((item) => !deletedCommentIds.current.has(item.id))
            .map((item) => changedComments.current.get(item.id) ?? item);
    }

    /** В подробном режиме сразу загружает комментарии. */
    useEffect(() => {
        if (!detail || !token) return undefined;
        let active = true;
        // Если диалог открыли во время реакции в ленте, сначала дождёмся её результата.
        const pending = mutationTails.get(mutationKey) ?? Promise.resolve();
        pending
            .catch(() => {})
            .then(() =>
                active ? commentsApi.getComments(post.id, 1, COMMENTS_PAGE_SIZE, token) : null,
            )
            .then(async (result) => {
                if (!active || !result) return;
                let items = result.comments;
                if (focusCommentId && !items.some((item) => item.id === focusCommentId)) {
                    try {
                        const { comment } = await commentsApi.getComment(
                            post.id,
                            focusCommentId,
                            token,
                        );
                        items = [...items, comment];
                    } catch {
                        // Комментарий мог быть удалён: обычный список всё равно доступен.
                    }
                }
                if (!active) return;
                setComments(
                    sortComments(
                        items
                            .filter((item) => !deletedCommentIds.current.has(item.id))
                            .map((item) => changedComments.current.get(item.id) ?? item),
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
        focusCommentId,
        mutationKey,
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
                    ...mergeChanged(result.comments).filter((item) => !known.has(item.id)),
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
            await queueMutation(mutationKey, async () => {
                const result = replyTarget
                    ? await commentsApi.createComment(post.id, text, token, replyTarget.id)
                    : await commentsApi.createComment(post.id, text, token);
                changedComments.current.set(result.comment.id, result.comment);
                setComments((current) =>
                    current.some((item) => item.id === result.comment.id)
                        ? current
                        : sortComments([...current, result.comment]),
                );
                onPostUpdate(post.id, (current) =>
                    summaryPatch(result, { commentsCount: current.commentsCount + 1 }),
                );
                setReplyTarget(null);
            });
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
        await queueMutation(mutationKey, async () => {
            const result = await commentsApi.editComment(post.id, commentId, text, token);
            changedComments.current.set(commentId, result.comment);
            setComments((current) =>
                current.map((item) => (item.id === commentId ? result.comment : item)),
            );
            if (Object.hasOwn(result, "previewComment"))
                onPostUpdate(post.id, summaryPatch(result));
        });
    }

    /** Удаляет свой комментарий и синхронно обновляет счётчик поста. */
    async function deleteComment(commentId) {
        await queueMutation(mutationKey, async () => {
            const result = await commentsApi.deleteComment(post.id, commentId, token);
            deletedCommentIds.current.add(commentId);
            changedComments.current.delete(commentId);
            setComments((current) => current.filter((item) => item.id !== commentId));
            setReplyTarget((target) => (target?.id === commentId ? null : target));
            onPostUpdate(post.id, (current) =>
                summaryPatch(result ?? {}, {
                    commentsCount: Math.max(0, current.commentsCount - 1),
                }),
            );
        });
    }

    async function toggleCommentLike(commentId, liked) {
        if (!token) return;
        await queueMutation(mutationKey, async () => {
            const result = await commentsApi.setLike(post.id, commentId, liked, token);
            const patch = { likesCount: result.likesCount, isLiked: result.isLiked };
            const existing =
                changedComments.current.get(commentId) ??
                comments.find((item) => item.id === commentId);
            if (existing) changedComments.current.set(commentId, { ...existing, ...patch });
            setComments((current) =>
                current.map((item) => (item.id === commentId ? { ...item, ...patch } : item)),
            );
            if (Object.hasOwn(result, "previewComment"))
                onPostUpdate(post.id, summaryPatch(result));
        });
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
        toggleCommentLike,
        selectReply,
        cancelReply,
    };
}
