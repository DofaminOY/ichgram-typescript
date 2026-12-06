/** Проверяет только допустимые поля и не преобразует пароль. */
function record(body: unknown): Record<string, unknown> {
    return typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
}

export function validateForgotPassword(body: unknown) {
    const input = record(body);
    const identifier =
        typeof input.identifier === "string" ? input.identifier.trim().toLowerCase() : "";
    if (
        Object.keys(input).some((key) => key !== "identifier") ||
        identifier.length > 254 ||
        !(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier) || /^[a-z0-9._]{3,30}$/.test(identifier))
    )
        return null;
    return { identifier };
}

export function validateResetPassword(body: unknown) {
    const input = record(body);
    const token = typeof input.token === "string" ? input.token : "";
    const password = typeof input.password === "string" ? input.password : "";
    const fields: Record<string, string> = {};
    if (!/^[a-f0-9]{64}$/.test(token)) fields.token = "Invalid or expired reset link";
    const bytes = Buffer.byteLength(password, "utf8");
    if (bytes < 8 || bytes > 72) fields.password = "Password must contain 8-72 UTF-8 bytes";
    if (Object.keys(input).some((key) => key !== "token" && key !== "password"))
        fields.body = "Unexpected fields";
    return Object.keys(fields).length
        ? { valid: false as const, fields }
        : { valid: true as const, data: { token, password } };
}
