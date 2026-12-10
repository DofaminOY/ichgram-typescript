import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

/** Открывает диалог в истории текущей страницы без сохранения токена. */
export function usePostDialogHistory({ posts, userId, stateKey, scope }) {
    const location = useLocation();
    const navigate = useNavigate();
    const selection = location.state?.[stateKey];
    const selectedPost =
        selection && selection.userId === userId && selection.scope === scope
            ? (posts.find((post) => post.id === selection.postId) ?? null)
            : null;
    const open = Boolean(selectedPost);
    const activeEntry = useRef(null);
    const trigger = useRef(null);

    // Не закрываем следующую страницу запоздалым или повторным вызовом.
    useLayoutEffect(() => {
        activeEntry.current = open ? location.key : null;
        return () => {
            activeEntry.current = null;
        };
    }, [open, location.key]);

    useEffect(() => {
        if (!open) return undefined;
        const previousOverflow = document.body.style.overflow;
        const previousGutter = document.documentElement.style.scrollbarGutter;
        const opener = trigger.current;
        if (window.innerWidth > document.documentElement.clientWidth) {
            document.documentElement.style.scrollbarGutter = "stable";
        }
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = previousOverflow;
            document.documentElement.style.scrollbarGutter = previousGutter;
            if (opener?.isConnected) opener.focus({ preventScroll: true });
        };
    }, [open]);

    const closePost = useCallback(() => {
        if (activeEntry.current !== location.key) return;
        activeEntry.current = null;
        navigate(-1);
    }, [location.key, navigate]);

    function openPost(post, options = {}) {
        if (activeEntry.current !== null) return;
        trigger.current = document.activeElement;
        // Блокируем повторное открытие до фиксации новой записи истории.
        activeEntry.current = "opening";
        navigate(
            { pathname: location.pathname, search: location.search, hash: location.hash },
            {
                state: {
                    ...location.state,
                    [stateKey]: {
                        postId: post.id,
                        userId,
                        scope,
                        focusCommentId: options.focusCommentId,
                        focusComposer: options.focusComposer,
                    },
                },
                preventScrollReset: true,
            },
        );
    }

    return { selectedPost, selection, openPost, closePost };
}
