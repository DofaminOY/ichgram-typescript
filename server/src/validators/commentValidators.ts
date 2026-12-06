/** Проверенные поля нового комментария. */
export interface CommentInput {
    text: string;
}

type ValidationResult =
    { valid: true; data: CommentInput } | { valid: false; fields: Record<string, string> };

/** Ограничивает комментарий 1–1000 символами и запрещает лишние поля. */
export function validateCommentInput(body: unknown): ValidationResult {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return { valid: false, fields: { text: "Comment text is required" } };
    }

    const input = body as Record<string, unknown>;
    const fields: Record<string, string> = {};
    if (Object.keys(input).some((key) => key !== "text")) {
        fields.body = "Only text can be provided";
    }

    const text = typeof input.text === "string" ? input.text.trim() : "";
    const length = Array.from(text).length;
    if (length < 1 || length > 1000) {
        fields.text = "Comment must contain 1-1000 characters";
    }

    if (Object.keys(fields).length > 0) return { valid: false, fields };
    return { valid: true, data: { text } };
}

/** Только при создании можно указать комментарий, на который отвечаем. */
export function validateCreateCommentInput(
    body: unknown,
):
    | { valid: true; data: CommentInput & { replyToCommentId?: string } }
    | { valid: false; fields: Record<string, string> } {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return validateCommentInput(body);
    }
    const { replyToCommentId, ...rest } = body as Record<string, unknown>;
    const result = validateCommentInput(rest);
    if (!result.valid) return result;
    if (replyToCommentId === undefined) return result;
    if (typeof replyToCommentId !== "string" || !/^[a-f\d]{24}$/i.test(replyToCommentId)) {
        return { valid: false, fields: { replyToCommentId: "Invalid comment ID" } };
    }
    return { valid: true, data: { ...result.data, replyToCommentId } };
}
