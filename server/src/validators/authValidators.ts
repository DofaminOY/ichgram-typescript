
/** Данные регистрации после проверки и нормализации. */
export interface RegisterData {
    email: string;
    username: string;
    fullName: string;
    password: string;
}

type ValidationResult =
    | { valid: true; data: RegisterData }
    | { valid: false; fields: Record<string, string> };

/** Проверяет поля регистрации, не меняя пароль и не доверяя типам из req.body. */
export function validateRegistrationData(body: unknown): ValidationResult {
    const input: Record<string, unknown> =
        typeof body === "object" && body !== null && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : {};

    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
    const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
    const password = typeof input.password === "string" ? input.password : "";
    const fields: Record<string, string> = {};

    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        fields.email = "Enter a valid email";
    }
    if (!/^[a-z0-9._]{3,30}$/.test(username)) {
        fields.username = "Username must contain 3-30 letters, digits, dots or underscores";
    }
    if (Array.from(fullName).length < 1 || Array.from(fullName).length > 80) {
        fields.fullName = "Full name must contain 1-80 characters";
    }

    const passwordBytes = Buffer.byteLength(password, "utf8");
    if (passwordBytes < 8 || passwordBytes > 72) {
        fields.password = "Password must contain 8-72 UTF-8 bytes";
    }

    if (Object.keys(fields).length > 0) {
        return { valid: false, fields };
    }

    return { valid: true, data: { email, username, fullName, password } };
}

/** Проверенные данные для входа по email или имени пользователя. */
export interface LoginData {
    identifier: string;
    password: string;
}

type LoginValidationResult =
    | { valid: true; data: LoginData }
    | { valid: false; fields: Record<string, string> };

/** Проверяет форму входа: нормализует идентификатор, но не меняет пароль. */
export function validateLoginData(body: unknown): LoginValidationResult {
    const input: Record<string, unknown> =
        typeof body === "object" && body !== null && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : {};

    const identifier =
        typeof input.identifier === "string"
            ? input.identifier.trim().toLowerCase()
            : "";
    const password = typeof input.password === "string" ? input.password : "";
    const fields: Record<string, string> = {};

    if (identifier.length === 0 || identifier.length > 254) {
        fields.identifier = "Enter an email or username";
    }

    if (Buffer.byteLength(password, "utf8") === 0 || Buffer.byteLength(password, "utf8") > 72) {
        fields.password = "Enter a valid password";
    }

    if (Object.keys(fields).length > 0) {
        return { valid: false, fields };
    }

    return { valid: true, data: { identifier, password } };
}
