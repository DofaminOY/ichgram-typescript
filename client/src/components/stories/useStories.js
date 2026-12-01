import { useViewState } from "../../store/useViewState";
import { storiesSlice } from "../../store/viewSlices";
import { useCallback, useEffect } from "react";
import { useNow } from "../../hooks/useNow";
import { storiesApi } from "../../api/storiesApi";
import { activeGroups } from "./storyState";

/** Обновляет список при фокусе и раз в минуту; отменяет устаревшие запросы. */
export function useStories(token, authorId) {
    const key = `${token}:${authorId ?? "feed"}`;
    const now = useNow(1000);
    const [{ revision, state }, { setRevision, setState }] = useViewState(storiesSlice);
    const refresh = useCallback(() => setRevision((old) => old + 1), [setRevision]);
    useEffect(() => {
        if (!token) return undefined;
        let active = true;
        let controller;
        async function load() {
            controller?.abort();
            const request = new AbortController();
            controller = request;
            try {
                const result = await storiesApi.list(token, authorId, request.signal);
                if (active && !request.signal.aborted)
                    setState({ key, groups: result.groups, error: "" });
            } catch (cause) {
                if (active && !request.signal.aborted)
                    setState((old) => ({
                        key,
                        groups: old.key === key ? old.groups : [],
                        error: cause.message || "Could not load stories.",
                    }));
            }
        }
        load();
        const timer = window.setInterval(load, 60_000);
        window.addEventListener("focus", load);
        return () => {
            active = false;
            controller?.abort();
            window.clearInterval(timer);
            window.removeEventListener("focus", load);
        };
    }, [token, authorId, key, revision, setState]);
    const markViewed = useCallback(
        (id) =>
            setState((old) =>
                old.key !== key
                    ? old
                    : {
                          ...old,
                          groups: old.groups.map((group) => ({
                              ...group,
                              stories: group.stories.map((story) =>
                                  story.id === id ? { ...story, viewed: true } : story,
                              ),
                          })),
                      },
            ),
        [key, setState],
    );
    const remove = useCallback(
        (id) =>
            setState((old) =>
                old.key !== key
                    ? old
                    : {
                          ...old,
                          groups: old.groups.map((group) => ({
                              ...group,
                              stories: group.stories.filter((story) => story.id !== id),
                          })),
                      },
            ),
        [key, setState],
    );
    return {
        groups: state.key === key ? activeGroups(state.groups, now) : [],
        error: state.key === key ? state.error : "",
        refresh,
        markViewed,
        remove,
    };
}
