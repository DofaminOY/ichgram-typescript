import { useEffect, useState } from "react";
import { postsApi } from "../api/postsApi";
import { PostDetailsDialog } from "../components/posts/PostDetailsDialog";
import { PostGrid } from "../components/posts/PostGrid";
import { useAuth } from "../hooks/useAuth";
import styles from "./ExplorePage.module.css";

const PAGE_SIZE = 20;
const MAX_EXPLORE_POSTS = 100;

/** Загружает случайные публикации без повторов и изолирует данные разных сессий. */
export function ExplorePage() {
    const { token } = useAuth();
    const [selection, setSelection] = useState({ token: null, postId: null });
    const [explore, setExplore] = useState({
        sessionToken: null,
        posts: [],
        hasMore: false,
        loadingMore: false,
        error: "",
    });

    // Не показываем публикации прежней сессии до завершения нового запроса.
    const isCurrent = explore.sessionToken === token;
    const loading = !isCurrent;
    const posts = isCurrent ? explore.posts : [];
    const hasMore = isCurrent && explore.hasMore;
    const loadingMore = isCurrent && explore.loadingMore;
    const error = isCurrent ? explore.error : "";
    const selectedPost =
        selection.token === token
            ? (posts.find((post) => post.id === selection.postId) ?? null)
            : null;

    useEffect(() => {
        let active = true;
        postsApi
            .getExplore(PAGE_SIZE, [], token)
            .then((result) => {
                if (!active) return;

                const known = new Set();
                const uniquePosts = (result.data?.posts ?? [])
                    .filter((post) => {
                        if (known.has(post.id)) return false;
                        known.add(post.id);
                        return true;
                    })
                    .slice(0, MAX_EXPLORE_POSTS);

                setExplore({
                    sessionToken: token,
                    posts: uniquePosts,
                    hasMore:
                        Boolean(result.meta?.hasMore) && uniquePosts.length < MAX_EXPLORE_POSTS,
                    loadingMore: false,
                    error: "",
                });
            })
            .catch((cause) => {
                if (!active) return;
                setExplore({
                    sessionToken: token,
                    posts: [],
                    hasMore: false,
                    loadingMore: false,
                    error: cause.message || "Could not load Explore.",
                });
            });

        // Игнорируем ответы, относящиеся к предыдущему токену.
        return () => {
            active = false;
        };
    }, [token]);

    /** Догружает случайные публикации, исключая все уже показанные идентификаторы. */
    async function loadMore() {
        if (loading || loadingMore || !hasMore || posts.length >= MAX_EXPLORE_POSTS) return;

        const requestToken = token;
        const exclude = posts.map((post) => post.id);

        setExplore((current) =>
            current.sessionToken === requestToken
                ? { ...current, loadingMore: true, error: "" }
                : current,
        );

        try {
            const result = await postsApi.getExplore(PAGE_SIZE, exclude, requestToken);
            setExplore((current) => {
                if (current.sessionToken !== requestToken) return current;

                const known = new Set(current.posts.map((post) => post.id));
                const unique = (result.data?.posts ?? []).filter((post) => {
                    if (known.has(post.id)) return false;
                    known.add(post.id);
                    return true;
                });
                const combined = [...current.posts, ...unique].slice(0, MAX_EXPLORE_POSTS);

                return {
                    ...current,
                    posts: combined,
                    hasMore:
                        Boolean(result.meta?.hasMore) &&
                        unique.length > 0 &&
                        combined.length < MAX_EXPLORE_POSTS,
                    loadingMore: false,
                    error: "",
                };
            });
        } catch (cause) {
            setExplore((current) =>
                current.sessionToken === requestToken
                    ? {
                          ...current,
                          loadingMore: false,
                          error: cause.message || "Could not load more posts.",
                      }
                    : current,
            );
        }
    }

    /** Синхронизирует лайки, комментарии и изменение поста с сеткой. */
    function updatePost(postId, changes) {
        setExplore((current) =>
            current.sessionToken !== token
                ? current
                : {
                      ...current,
                      posts: current.posts.map((post) => {
                          if (post.id !== postId) return post;
                          const patch = typeof changes === "function" ? changes(post) : changes;
                          return { ...post, ...patch };
                      }),
                  },
        );
    }

    /** Удаляет плитку только после подтверждённого удаления на сервере. */
    function deletePost(postId) {
        setExplore((current) =>
            current.sessionToken !== token
                ? current
                : { ...current, posts: current.posts.filter((post) => post.id !== postId) },
        );
        setSelection({ token, postId: null });
    }

    return (
        <div className={styles.page}>
            <section className={styles.content} aria-label="Explore posts">
                <h1 className={styles.heading}>Explore</h1>

                {loading && (
                    <p role="status" className={styles.message}>
                        Loading posts...
                    </p>
                )}

                {!loading && posts.length === 0 && !error && (
                    <div className={styles.empty}>
                        <h2>No posts to explore</h2>
                        <p>New photos will appear here.</p>
                    </div>
                )}

                {!loading && posts.length > 0 && (
                    <PostGrid
                        posts={posts}
                        onPostSelect={(post) => setSelection({ token, postId: post.id })}
                    />
                )}

                {error && (
                    <p role="alert" className={styles.error}>
                        {error}
                    </p>
                )}

                {!loading && hasMore && (
                    <button
                        type="button"
                        className={styles.more}
                        onClick={loadMore}
                        disabled={loadingMore}
                    >
                        {loadingMore ? "Loading..." : "Load more"}
                    </button>
                )}

                {!loading && posts.length > 0 && !hasMore && (
                    <p className={styles.message}>You have seen all available posts.</p>
                )}
            </section>

            <PostDetailsDialog
                post={selectedPost}
                open={Boolean(selectedPost)}
                onClose={() => setSelection({ token, postId: null })}
                onPostUpdate={updatePost}
                onPostDelete={deletePost}
            />
        </div>
    );
}
