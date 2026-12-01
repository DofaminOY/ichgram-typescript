import { useViewState } from "../../store/useViewState";
import { searchSlice } from "../../store/viewSlices";
import { useEffect } from "react";
import { useAuth } from "../../hooks/useAuth";
import { searchApi } from "../../api/searchApi";
import { usersApi } from "../../api/usersApi";
import { UserSearchResult } from "./UserSearchResult";
import { Icon } from "../ui/Icon";
import { readHistory, rememberUser, writeHistory } from "./searchHistory";
import styles from "./SearchDrawer.module.css";

/** Разделяет состояние поиска и историю при смене аккаунта. */
export function SearchDrawer({ onClose }) {
    const { user, token } = useAuth();
    if (!user?.id || !token) return null;
    return <AccountSearch key={user.id} userId={user.id} token={token} onClose={onClose} />;
}

/** Выполняет поиск с задержкой и игнорирует отменённые ответы. */
function AccountSearch({ userId, token, onClose }) {
    const [
        { term, recent, hydrated, request, view },
        { setTerm, setRecent, setHydrated, setRequest, setView },
    ] = useViewState(searchSlice, () => ({
        recent: readHistory(userId),
    }));
    const query = term.trim();
    const loading =
        Boolean(query) &&
        (view.request?.revision !== request.revision ||
            view.request?.query !== request.query ||
            view.request?.page !== request.page);
    const sameQuery = view.request?.query === query;
    const items = sameQuery ? view.items : [];
    const error = !loading && sameQuery ? view.error : "";
    const recentIds = recent.map((item) => item.id).join(",");

    useEffect(() => {
        if (!request.query) return;
        const controller = new AbortController();
        const timer = window.setTimeout(
            () => {
                searchApi
                    .searchUsers(request.query, token, {
                        page: request.page,
                        signal: controller.signal,
                    })
                    .then(({ data, meta }) => {
                        if (controller.signal.aborted) return;
                        setView((old) => {
                            const merged = new Map(
                                (request.page > 1 && old.request?.query === request.query
                                    ? old.items
                                    : []
                                ).map((item) => [item.id, item]),
                            );
                            for (const item of data.users) merged.set(item.id, item);
                            return {
                                request: { ...request },
                                items: [...merged.values()],
                                hasMore: Boolean(meta?.hasMore),
                                error: "",
                            };
                        });
                    })
                    .catch((cause) => {
                        if (controller.signal.aborted) return;
                        setView((old) => ({
                            request: { ...request },
                            items:
                                request.page > 1 && old.request?.query === request.query
                                    ? old.items
                                    : [],
                            hasMore: false,
                            error: cause.message || "Search failed.",
                        }));
                    });
            },
            request.page === 1 ? 300 : 0,
        );
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [request, token, setView]);

    // Загружаем актуальные аватары истории без хранения base64 в localStorage.
    useEffect(() => {
        if (query || !recentIds) return;
        let active = true;
        Promise.allSettled(recentIds.split(",").map((id) => usersApi.getProfile(id, token))).then(
            (results) => {
                if (!active) return;
                const profiles = {};
                for (const result of results) {
                    const profile = result.status === "fulfilled" ? result.value.user : null;
                    if (profile?.id) profiles[profile.id] = profile;
                }
                setHydrated(profiles);
            },
        );
        return () => {
            active = false;
        };
    }, [query, recentIds, token, setHydrated]);

    /** Сбрасывает пагинацию только при изменении нормализованного запроса. */
    function changeTerm(value) {
        setTerm(value);
        const next = value.trim();
        if (next !== request.query)
            setRequest((old) => ({ query: next, page: 1, revision: old.revision + 1 }));
    }

    /** Сохраняет только действительно открытые профили. */
    function select(profile) {
        const next = rememberUser(recent, profile);
        setRecent(next);
        writeHistory(userId, next);
        onClose?.();
    }

    function remove(id) {
        const next = recent.filter((item) => item.id !== id);
        setRecent(next);
        writeHistory(userId, next);
    }

    function clearHistory() {
        setRecent([]);
        writeHistory(userId, []);
    }

    return (
        <div className={styles.root}>
            <div className={styles.inputRow}>
                <input
                    aria-label="Search users"
                    placeholder="Search"
                    type="search"
                    value={term}
                    maxLength={80}
                    autoComplete="off"
                    onChange={(event) => changeTerm(event.target.value)}
                />
                {term && (
                    <button type="button" aria-label="Clear search" onClick={() => changeTerm("")}>
                        <Icon name="search-clear" size={20} />
                    </button>
                )}
            </div>
            <div className={styles.body} aria-busy={loading}>
                <div className={styles.heading}>
                    <h3>{query ? "Results" : "Recent"}</h3>
                    {!query && recent.length > 0 && (
                        <button type="button" className={styles.action} onClick={clearHistory}>
                            Clear all
                        </button>
                    )}
                </div>
                <ul className={styles.list}>
                    {(query ? items : recent.map((item) => hydrated[item.id] || item)).map(
                        (item) => (
                            <UserSearchResult
                                key={item.id}
                                user={item}
                                onSelect={select}
                                onRemove={query ? undefined : remove}
                            />
                        ),
                    )}
                </ul>
                {!query && recent.length === 0 && (
                    <p className={styles.message}>No recent searches.</p>
                )}
                {loading && (
                    <p role="status" className={styles.message}>
                        Searching...
                    </p>
                )}
                {query && !loading && !error && items.length === 0 && (
                    <p className={styles.message}>No results found.</p>
                )}
                {error && (
                    <>
                        <p role="alert" className={styles.message}>
                            {error}
                        </p>
                        <button
                            type="button"
                            className={styles.action}
                            onClick={() =>
                                setRequest((old) => ({ ...old, revision: old.revision + 1 }))
                            }
                        >
                            Retry
                        </button>
                    </>
                )}
                {query && !loading && !error && view.hasMore && (
                    <button
                        type="button"
                        className={styles.action}
                        onClick={() => setRequest((old) => ({ ...old, page: old.page + 1 }))}
                    >
                        Load more
                    </button>
                )}
            </div>
        </div>
    );
}
