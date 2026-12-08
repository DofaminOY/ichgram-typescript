import { useEffect } from "react";
import { followsApi } from "../../api/followsApi";
import { usersApi } from "../../api/usersApi";
import { useViewState } from "../../store/useViewState";
import { profileSlice } from "../../store/viewSlices";

const PAGE_SIZE = 20;

/** Исключает повторяющиеся публикации, сохраняя порядок ответа сервера. */
function uniquePosts(items, existing = []) {
    const seen = new Set(existing.map((post) => post.id));
    return items.filter((post) => {
        if (seen.has(post.id)) return false;
        seen.add(post.id);
        return true;
    });
}

/** Управляет данными профиля и выбранной публикацией в одной области Redux. */
export function useProfilePage({ profileId, viewerId, token }) {
    const requestKey = `${token ?? ""}:${profileId ?? ""}`;
    const [{ selected, view }, { setSelected, setView }] = useViewState(profileSlice);

    const current = view.key === requestKey;
    const loading = !current;
    const profile = current ? view.profile : null;
    const posts = current ? view.posts : [];
    const error = current ? view.error : "";
    const isSelf = Boolean(
        profile?.id && viewerId && profile.id.toLowerCase() === viewerId.toLowerCase(),
    );
    const selectedPost =
        selected.key === requestKey
            ? (posts.find((post) => post.id === selected.postId) ?? null)
            : null;

    useEffect(() => {
        if (!profileId || !token) return undefined;
        let active = true;

        Promise.all([
            usersApi.getProfile(profileId, token),
            usersApi.getPosts(profileId, 1, PAGE_SIZE, token),
        ])
            .then(([profileResult, postResult]) => {
                if (!active) return;
                setView({
                    key: requestKey,
                    profile: profileResult.user,
                    counts: profileResult.counts,
                    posts: uniquePosts(postResult.data?.posts ?? []),
                    page: 1,
                    hasMore: Boolean(postResult.meta?.hasMore),
                    loadingMore: false,
                    followPending: false,
                    isFollowing: Boolean(profileResult.isFollowing),
                    error: "",
                    actionError: "",
                });
            })
            .catch((cause) => {
                if (!active) return;
                setView({
                    key: requestKey,
                    profile: null,
                    counts: null,
                    posts: [],
                    page: 1,
                    hasMore: false,
                    loadingMore: false,
                    followPending: false,
                    isFollowing: false,
                    error: cause.message || "Could not load this profile.",
                    actionError: "",
                });
            });

        return () => {
            active = false;
        };
    }, [profileId, token, requestKey, setView]);

    /** Меняет подписку без оптимистического изменения счётчиков. */
    async function toggleFollow() {
        if (!current || !profile || isSelf || view.followPending) return;
        const wasFollowing = view.isFollowing;
        setView((prev) =>
            prev.key === requestKey ? { ...prev, followPending: true, actionError: "" } : prev,
        );
        try {
            const result = wasFollowing
                ? await followsApi.unfollow(profile.id, token)
                : await followsApi.follow(profile.id, token);
            setView((prev) =>
                prev.key === requestKey
                    ? {
                          ...prev,
                          followPending: false,
                          isFollowing: result.isFollowing,
                          counts: { ...prev.counts, followers: result.followersCount },
                      }
                    : prev,
            );
        } catch (cause) {
            setView((prev) =>
                prev.key === requestKey
                    ? {
                          ...prev,
                          followPending: false,
                          actionError: cause.message || "Could not update follow.",
                      }
                    : prev,
            );
        }
    }

    /** Добавляет страницу публикаций без повторов. */
    async function loadMore() {
        if (!current || !profile || view.loadingMore || !view.hasMore) return;
        const nextPage = view.page + 1;
        setView((prev) =>
            prev.key === requestKey ? { ...prev, loadingMore: true, actionError: "" } : prev,
        );
        try {
            const result = await usersApi.getPosts(profile.id, nextPage, PAGE_SIZE, token);
            setView((prev) => {
                if (prev.key !== requestKey) return prev;
                const unique = uniquePosts(result.data?.posts ?? [], prev.posts);
                return {
                    ...prev,
                    posts: [...prev.posts, ...unique],
                    page: nextPage,
                    hasMore: Boolean(result.meta?.hasMore),
                    loadingMore: false,
                };
            });
        } catch (cause) {
            setView((prev) =>
                prev.key === requestKey
                    ? {
                          ...prev,
                          loadingMore: false,
                          actionError: cause.message || "Could not load more posts.",
                      }
                    : prev,
            );
        }
    }

    /** Синхронизирует изменения в карточке с текущей сеткой. */
    function updatePost(postId, changes) {
        setView((prev) =>
            prev.key !== requestKey
                ? prev
                : {
                      ...prev,
                      posts: prev.posts.map((post) => {
                          if (post.id !== postId) return post;
                          const patch = typeof changes === "function" ? changes(post) : changes;
                          return { ...post, ...patch };
                      }),
                  },
        );
    }

    /** Убирает удалённый пост из текущего профиля после подтверждения API. */
    function deletePost(postId) {
        setView((prev) =>
            prev.key !== requestKey
                ? prev
                : {
                      ...prev,
                      posts: prev.posts.filter((post) => post.id !== postId),
                      counts: { ...prev.counts, posts: Math.max(0, (prev.counts?.posts ?? 0) - 1) },
                  },
        );
        closePost();
    }

    function selectPost(post) {
        setSelected({ key: requestKey, postId: post.id });
    }

    function closePost() {
        setSelected({ key: requestKey, postId: null });
    }

    return {
        view,
        loading,
        profile,
        posts,
        error,
        isSelf,
        selectedPost,
        toggleFollow,
        loadMore,
        updatePost,
        deletePost,
        selectPost,
        closePost,
    };
}
