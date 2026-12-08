import { likesApi } from "../../api/likesApi";

/** Управляет реакцией на публикацию в общей области состояния карточки. */
export function usePostLikes({ post, token, onPostUpdate, view, actions }) {
    const { likePending, likeError } = view;
    const { setLikePending, setLikeError } = actions;

    /** Получает подтверждённые сервером состояние и количество лайков. */
    async function toggleLike() {
        if (!token || likePending) return;
        setLikePending(true);
        setLikeError("");
        try {
            const result = await likesApi.setLike(post.id, !post.isLiked, token);
            onPostUpdate(post.id, {
                isLiked: result.isLiked,
                likesCount: result.likesCount,
            });
        } catch (cause) {
            setLikeError(cause.message || "Could not update the like.");
        } finally {
            setLikePending(false);
        }
    }

    return { likePending, likeError, toggleLike };
}
