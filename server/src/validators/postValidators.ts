/** Результат проверки подписи к публикации. */
export type PostValidationResult =
    | { valid: true; data: { caption?: string } }
    | { valid: false; fields: Record<string, string> };

/** Проверяет подпись, не позволяя клиенту менять автора и служебные поля. */
export function validatePostInput(body: unknown, requireChange = false): PostValidationResult {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return { valid: false, fields: { body: "Enter post data" } };
    }

    const input = body as Record<string, unknown>;
    const fields: Record<string, string> = {};
    const data: { caption?: string } = {};

    if (Object.keys(input).some((key) => key !== "caption")) {
        fields.body = "Only caption can be changed";
    }

    if ("caption" in input) {
        if (typeof input.caption !== "string") {
            fields.caption = "Caption must be text";
        } else {
            const caption = input.caption.trim();
            if (Array.from(caption).length > 2200) {
                fields.caption = "Caption must not exceed 2200 characters";
            } else {
                data.caption = caption;
            }
        }
    } else if (requireChange) {
        fields.body = "Provide a caption or an image";
    }

    if (Object.keys(fields).length > 0) {
        return { valid: false, fields };
    }

    return { valid: true, data };
}
