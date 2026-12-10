import { Link } from "react-router";
import { useViewState } from "../store/useViewState";
import { feedSlice } from "../store/viewSlices";
import { useEffect } from "react";
import { usePostDialogHistory } from "../hooks/posts/usePostDialogHistory";
import { useSelector } from "react-redux";
import { selectFeedRevision } from "../store/navigationSlice";
import { postsApi } from "../api/postsApi";
import { StoriesTray } from "../components/stories/StorySurfaces";
import { PostDetailsDialog } from "../components/posts/PostDetailsDialog";
import { PostCard } from "../components/posts/PostCard";
import { FeedEndState } from "../components/posts/FeedEndState";
import { useAuth } from "../hooks/useAuth";
import styles from "./HomePage.module.css";

const PAGE_SIZE = 10;

/** Загружает ленту публикаций и не показывает данные предыдущей сессии. */
export function HomePage() {
    const { token, user } = useAuth();
    const feedRevision = useSelector(selectFeedRevision);
    // После создания поста revision меняется, и Home заново читает первую страницу.
    const feedKey = `${token}:${feedRevision}`;
    const [{ feed }, { setFeed }] = useViewState(feedSlice);

    // Пока данные для текущего токена не получены, показываем загрузку.
    const isCurrentFeed = feed.feedKey === feedKey;
    const loading = !isCurrentFeed;
    const posts = isCurrentFeed ? feed.posts : [];
    const hasMore = isCurrentFeed && feed.hasMore;
    const loadingMore = isCurrentFeed && feed.loadingMore;
    const error = isCurrentFeed ? feed.error : "";
    const { selectedPost, selection, openPost, closePost } = usePostDialogHistory({
        posts,
        userId: user?.id,
        stateKey: "homePost",
    });

    useEffect(() => {
        let active = true;

        postsApi
            .getFeed(1, PAGE_SIZE, token)
            .then((result) => {
                if (!active) return;

                // Асинхронно обновляем состояние только после ответа API.
                setFeed({
                    feedKey,
                    posts: result.posts,
                    page: 1,
                    hasMore: result.posts.length === PAGE_SIZE,
                    loadingMore: false,
                    error: "",
                });
            })
            .catch((cause) => {
                if (!active) return;

                setFeed({
                    feedKey,
                    posts: [],
                    page: 1,
                    hasMore: false,
                    loadingMore: false,
                    error: cause.message || "Could not load the feed.",
                });
            });

        // Не используем результат старого запроса после смены токена.
        return () => {
            active = false;
        };
    }, [token, feedKey, setFeed]);

    /** Загружает следующую страницу без повторов и без смешивания с другой сессией. */
    async function loadMore() {
        if (loading || loadingMore || !hasMore) return;

        const nextPage = feed.page + 1;
        setFeed((current) =>
            current.feedKey === feedKey ? { ...current, loadingMore: true, error: "" } : current,
        );

        try {
            const result = await postsApi.getFeed(nextPage, PAGE_SIZE, token);
            setFeed((current) => {
                if (current.feedKey !== feedKey) return current;

                const known = new Set(current.posts.map((post) => post.id));
                const uniquePosts = result.posts.filter((post) => !known.has(post.id));

                return {
                    ...current,
                    posts: [...current.posts, ...uniquePosts],
                    page: nextPage,
                    hasMore: result.posts.length === PAGE_SIZE,
                    loadingMore: false,
                };
            });
        } catch (cause) {
            setFeed((current) =>
                current.feedKey === feedKey
                    ? {
                          ...current,
                          loadingMore: false,
                          error: cause.message || "Could not load more posts.",
                      }
                    : current,
            );
        }
    }

    /** Обновляет отдельный пост, не сбрасывая остальные элементы ленты. */
    function updatePost(postId, changes) {
        setFeed((current) => {
            if (current.feedKey !== feedKey) return current;
            return {
                ...current,
                posts: current.posts.map((post) => {
                    if (post.id !== postId) return post;
                    const patch = typeof changes === "function" ? changes(post) : changes;
                    return { ...post, ...patch };
                }),
            };
        });
    }

    /** Убирает подтверждённый сервером удалённый пост из текущей ленты. */
    function deletePost(postId) {
        setFeed((current) =>
            current.feedKey === feedKey
                ? { ...current, posts: current.posts.filter((post) => post.id !== postId) }
                : current,
        );
    }

    return (
        <div className={styles.page}>
            <section className={styles.feed} aria-label="Post feed" inert={Boolean(selectedPost)}>
                <h1 className={styles.heading}>
                    <span className={styles.headingText}>Home</span>
                    <Link to="/" className={styles.brandLink} aria-label="ICHgram home">
                        Home
                    </Link>
                </h1>
                <StoriesTray />

                {loading && (
                    <p className={styles.message} role="status">
                        Loading posts...
                    </p>
                )}
                {!loading && posts.length === 0 && !error && (
                    <div className={styles.empty}>
                        <h2>No posts yet</h2>
                        <p>Photos shared by users will appear here.</p>
                    </div>
                )}

                <div className={styles.posts}>
                    {posts.map((post) => (
                        <PostCard
                            key={post.id}
                            post={post}
                            onOpenPost={(options) => openPost(post, options)}
                            onPostUpdate={updatePost}
                            onPostDelete={deletePost}
                        />
                    ))}
                </div>

                {error && (
                    <p className={styles.error} role="alert">
                        {error}
                    </p>
                )}
                {!loading && hasMore && (
                    <button
                        className={styles.more}
                        type="button"
                        onClick={loadMore}
                        disabled={loadingMore}
                    >
                        {loadingMore ? "Loading..." : "Load more"}
                    </button>
                )}
                {!loading && !error && posts.length > 0 && !hasMore && <FeedEndState />}
            </section>
            <PostDetailsDialog
                post={selectedPost}
                open={Boolean(selectedPost)}
                onClose={closePost}
                onPostUpdate={updatePost}
                onPostDelete={deletePost}
                focusCommentId={selection?.focusCommentId}
                focusComposer={selection?.focusComposer}
                historyModal
            />
        </div>
    );
}
