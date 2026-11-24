/** Возвращает относительное время в стиле макета Instagram на английском языке. */
export function formatRelativeTime(value, now = Date.now()) {
    if (!value) return "";
    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp)) return "";

    const elapsed = Math.max(0, now - timestamp);
    const minutes = Math.floor(elapsed / 60_000);
    const hours = Math.floor(elapsed / 3_600_000);
    const days = Math.floor(elapsed / 86_400_000);
    const weeks = Math.floor(elapsed / 604_800_000);

    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min`;
    if (hours < 24) return `${hours} h.`;
    if (days < 7) return `${days} ${days === 1 ? "day" : "days"}`;
    if (weeks < 4) return `${weeks} ${weeks === 1 ? "week" : "weeks"}`;

    // Старые публикации показываем календарной датой, как в Instagram.
    return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
    }).format(timestamp);
}

/** Возвращает точную дату и время в часовом поясе браузера для подсказки. */
export function formatExactDateTime(value) {
    if (!value) return "";
    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp)) return "";
    return new Intl.DateTimeFormat("en-US", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).format(timestamp);
}
