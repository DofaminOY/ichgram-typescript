export const COMMENT_EDIT_WINDOW_MS = 10 * 60 * 1000;

/** Показывает кнопку Edit только первые десять минут после создания. */
export function canEditComment(createdAt, now = Date.now()) {
    const timestamp = new Date(createdAt).getTime();
    return Number.isFinite(timestamp) && now < timestamp + COMMENT_EDIT_WINDOW_MS;
}
