const MAX_RECENT = 10;

/** Изолирует историю каждого аккаунта и не сохраняет токены или большие фотографии. */
export function historyKey(userId) {
    return `ichgram:search:recent:${userId}`;
}

/** Читает только безопасные поля; повреждённое хранилище не ломает поиск. */
export function readHistory(userId) {
    try {
        const entries = JSON.parse(localStorage.getItem(historyKey(userId)) || "[]");
        if (!Array.isArray(entries)) return [];
        return entries
            .filter(
                (item) => item && typeof item.id === "string" && typeof item.username === "string",
            )
            .slice(0, MAX_RECENT)
            .map(snapshot);
    } catch {
        return [];
    }
}

/** Ограничивает размер истории, не дублируя изображения в формате base64. */
function snapshot(user) {
    const image =
        typeof user.profileImage === "string" && /^https?:\/\//i.test(user.profileImage)
            ? user.profileImage
            : null;
    return {
        id: user.id,
        username: user.username,
        fullName: typeof user.fullName === "string" ? user.fullName : "",
        profileImage: image,
    };
}

/** Добавляет выбранный профиль в начало списка без повторов. */
export function rememberUser(entries, user) {
    return [snapshot(user), ...entries.filter((item) => item.id !== user.id)].slice(0, MAX_RECENT);
}

/** Сохраняет историю; запрет или переполнение localStorage не мешают навигации. */
export function writeHistory(userId, entries) {
    try {
        localStorage.setItem(historyKey(userId), JSON.stringify(entries.map(snapshot)));
    } catch {
        /* История доступна в открытой панели. */
    }
}
