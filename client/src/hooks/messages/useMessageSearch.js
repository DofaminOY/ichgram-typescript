import { useEffect } from "react";
import { messagesApi } from "../../api/messagesApi";

/** Выполняет поиск контактов с задержкой и игнорирует устаревшие ответы. */
export function useMessageSearch({ token, searchTerm, search, setSearchTerm, setSearch }) {
    useEffect(() => {
        const query = searchTerm.trim();
        if (!query) return;
        let active = true;
        const timeout = setTimeout(() => {
            messagesApi
                .searchUsers(query, token)
                .then((result) => {
                    if (active) setSearch({ query, items: result.users, error: "" });
                })
                .catch((cause) => {
                    if (active) setSearch({ query, items: [], error: cause.message });
                });
        }, 300);
        return () => {
            active = false;
            clearTimeout(timeout);
        };
    }, [searchTerm, token, setSearch]);

    function changeSearchTerm(value) {
        setSearchTerm(value);
        setSearch({ query: "", items: [], error: "" });
    }

    const results = search.query === searchTerm.trim() ? search.items : [];
    return { results, changeSearchTerm };
}
