import type { Types } from "mongoose";

interface PublicUserInput {
    _id: Types.ObjectId;
    username: string;
    fullName: string;
    bio?: string;
    website?: string | null;
    profileImage?: string | null;
}

/** Возвращает публичные поля пользователя без email и passwordHash. */
export function serializeUser(user: PublicUserInput) {
    return {
        id: user._id.toString(),
        username: user.username,
        fullName: user.fullName,
        bio: user.bio ?? "",
        website: user.website ?? null,
        profileImage: user.profileImage ?? null,
    };
}
