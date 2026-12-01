import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { followsApi } from "../api/followsApi";
import { usersApi } from "../api/usersApi";
import { PostDetailsDialog } from "../components/posts/PostDetailsDialog";
import { PostGrid } from "../components/posts/PostGrid";
import { ProfileHeader } from "../components/profile/ProfileHeader";
import { LogoutButton } from "../components/auth/LogoutButton";
import { useAuth } from "../hooks/useAuth";
import styles from "./ProfilePage.module.css";

const PAGE_SIZE = 20;

/** Загружает свой или чужой профиль, используя существующие API и компоненты Explore. */
export function ProfilePage() {
    const { userId } = useParams();
    const { user, token } = useAuth();
    const profileId = userId === "me" ? user?.id : userId;
    const requestKey = `${token ?? ""}:${profileId ?? ""}`;
    const [selected, setSelected] = useState({ key: null, postId: null });
    const [view, setView] = useState({
        key: null,
        profile: null,
        counts: null,
        posts: [],
        page: 1,
        hasMore: false,
        loadingMore: false,
        followPending: false,
        isFollowing: false,
        error: "",
        actionError: "",
    });

    const current = view.key === requestKey;
    const loading = !current;
    const profile = current ? view.profile : null;
    const posts = current ? view.posts : [];
    const error = current ? view.error : "";
    const isSelf = Boolean(
        profile?.id && user?.id && profile.id.toLowerCase() === user.id.toLowerCase(),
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
                const seen = new Set();
                const unique = (postResult.data?.posts ?? []).filter((post) => {
                    if (seen.has(post.id)) return false;
                    seen.add(post.id);
                    return true;
                });
                setView({
                    key: requestKey,
                    profile: profileResult.user,
                    counts: profileResult.counts,
                    posts: unique,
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
    }, [profileId, token, requestKey]);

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
                const seen = new Set(prev.posts.map((post) => post.id));
                const unique = (result.data?.posts ?? []).filter((post) => {
                    if (seen.has(post.id)) return false;
                    seen.add(post.id);
                    return true;
                });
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
        setSelected({ key: requestKey, postId: null });
    }

    return (
        <div className={styles.page}>
            <section className={styles.content} aria-label="User profile">
                {loading && (
                    <p role="status" className={styles.message}>
                        Loading profile...
                    </p>
                )}
                {!loading && error && (
                    <p role="alert" className={styles.error}>
                        {error}
                    </p>
                )}
                {!loading && profile && (
                    <>
                        <ProfileHeader
                            key={profile.id}
                            profile={profile}
                            counts={view.counts}
                            isSelf={isSelf}
                            isFollowing={view.isFollowing}
                            followPending={view.followPending}
                            onFollow={toggleFollow}
                        />
                        {isSelf && (
                            <div className={styles.mobileLogout}>
                                <LogoutButton className={styles.logoutButton} />
                            </div>
                        )}
                        {view.actionError && (
                            <p role="alert" className={styles.error}>
                                {view.actionError}
                            </p>
                        )}
                        <section className={styles.gallery} aria-label="Profile posts">
                            {posts.length > 0 ? (
                                <PostGrid
                                    posts={posts}
                                    onPostSelect={(post) =>
                                        setSelected({ key: requestKey, postId: post.id })
                                    }
                                />
                            ) : (
                                <div className={styles.empty}>
                                    <h2>No posts yet</h2>
                                    <p>
                                        {isSelf
                                            ? "Your photos will appear here."
                                            : "This user has not shared any photos yet."}
                                    </p>
                                </div>
                            )}
                            {view.hasMore && (
                                <button
                                    className={styles.more}
                                    type="button"
                                    disabled={view.loadingMore}
                                    onClick={loadMore}
                                >
                                    {view.loadingMore ? "Loading..." : "Load more"}
                                </button>
                            )}
                        </section>
                    </>
                )}
            </section>
            <PostDetailsDialog
                post={selectedPost}
                open={Boolean(selectedPost)}
                onClose={() => setSelected({ key: requestKey, postId: null })}
                onPostUpdate={updatePost}
                onPostDelete={deletePost}
            />
        </div>
    );
}
