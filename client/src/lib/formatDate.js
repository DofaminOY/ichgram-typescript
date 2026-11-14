/** Форматирует дату по указанной локали; при некорректной дате возвращает пустую строку. */
export function formatDate(value, locale = "en") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(locale).format(date);
}
