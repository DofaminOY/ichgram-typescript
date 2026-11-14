/**
 * Описывает формат успешного HTTP-ответа сервера: { data, meta? }.
 * @typedef {{ data: unknown, meta?: Record<string, unknown> }} ApiSuccess
 */

/**
 * Описывает формат ответа сервера с ошибкой.
 * @typedef {{ error: { code: string, message: string, fields?: Record<string, string> } }} ApiErrorBody
 */

export { };
