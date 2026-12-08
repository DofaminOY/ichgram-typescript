/** Разрешённые поля редактирования собственного профиля. */
export interface ProfileUpdateData {
    username?: string;
    fullName?: string;
    bio?: string;
    website?: string | null;
}

type ValidationResult =
    | { valid: true; data: ProfileUpdateData; removeProfileImage?: true }
    | { valid: false; fields: Record<string, string> };

/** Проверяет только разрешённые поля и нормализует введённые данные. */
export function validateProfileUpdate(body: unknown, allowEmpty = false): ValidationResult {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return { valid: false, fields: { body: "Enter profile data" } };
    }

    const input = body as Record<string, unknown>;
    const data: ProfileUpdateData = {};
    const fields: Record<string, string> = {};
    const allowed = new Set(["username", "fullName", "bio", "website", "remove_profile_image"]);
    const removeProfileImage =
        input.remove_profile_image === true || input.remove_profile_image === "true";

    if (Object.keys(input).length === 0 && !allowEmpty) {
        fields.body = "Provide at least one field";
    }

    if (Object.keys(input).some((key) => !allowed.has(key))) {
        fields.body =
            "Only username, fullName, bio, website and remove_profile_image can be changed";
    }

    if ("remove_profile_image" in input && !removeProfileImage) {
        fields.remove_profile_image = "Use true to remove the profile photo";
    }

    if ("username" in input) {
        const username =
            typeof input.username === "string" ? input.username.trim().toLowerCase() : "";

        if (!/^[a-z0-9._]{3,30}$/.test(username)) {
            fields.username = "Username must contain 3-30 letters, digits, dots or underscores";
        } else {
            data.username = username;
        }
    }

    if ("fullName" in input) {
        const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
        const length = Array.from(fullName).length;

        if (length < 1 || length > 80) {
            fields.fullName = "Full name must contain 1-80 characters";
        } else {
            data.fullName = fullName;
        }
    }

    if ("bio" in input) {
        const bio = typeof input.bio === "string" ? input.bio.trim() : null;

        if (bio === null || Array.from(bio).length > 150) {
            fields.bio = "Bio must contain up to 150 characters";
        } else {
            data.bio = bio;
        }
    }

    if ("website" in input) {
        if (input.website === null || input.website === "") {
            data.website = null;
        } else if (typeof input.website !== "string") {
            fields.website = "Enter a valid http or https URL";
        } else {
            const website = input.website.trim();

            if (website === "") {
                data.website = null;
            } else if (website.length > 2048) {
                fields.website = "Website URL is too long";
            } else {
                try {
                    const url = new URL(website);
                    if (!["http:", "https:"].includes(url.protocol) || !url.hostname) {
                        fields.website = "Enter a valid http or https URL";
                    } else {
                        data.website = website;
                    }
                } catch {
                    fields.website = "Enter a valid http or https URL";
                }
            }
        }
    }

    if (Object.keys(fields).length > 0) {
        return { valid: false, fields };
    }

    return {
        valid: true,
        data,
        ...(removeProfileImage ? { removeProfileImage: true as const } : {}),
    };
}
