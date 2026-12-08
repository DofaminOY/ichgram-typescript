import { useViewState } from "../store/useViewState";
import { postSlice } from "../store/viewSlices";
import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { postsApi } from "../api/postsApi";
import { PostCard } from "../components/posts/PostCard";
import { useAuth } from "../hooks/useAuth";
import styles from "./PostPage.module.css";

/** Загружает публикацию по постоянному URL и синхронизирует изменения. */
export function PostPage() {
    const { postId } = useParams();
    const { token } = useAuth();
    const navigate = useNavigate();
    const key = `${token}:${postId}`;
    const [{ view }, { setView }] = useViewState(postSlice);
    useEffect(() => {
        if (!token) return undefined;
        let active = true;
        postsApi
            .getPost(postId, token)
            .then(({ post }) => {
                if (active) setView({ key, post, error: "" });
            })
            .catch((cause) => {
                if (active) setView({ key, post: null, error: cause.message || "Post not found." });
            });
        return () => {
            active = false;
        };
    }, [postId, token, key, setView]);
    function updatePost(id, patch) {
        setView((old) =>
            old.key === key && old.post?.id === id
                ? {
                      ...old,
                      post: {
                          ...old.post,
                          ...(typeof patch === "function" ? patch(old.post) : patch),
                      },
                  }
                : old,
        );
    }
    return (
        <div className={styles.page}>
            {view.key !== key ? (
                <p role="status">Loading post...</p>
            ) : view.error ? (
                <>
                    <p role="alert">{view.error}</p>
                    <Link to="/">Back to Home</Link>
                </>
            ) : (
                view.post && (
                    <>
                        <div className={styles.returnRow}>
                            <Link to="/">Back to Home</Link>
                        </div>
                        <div className={styles.post}>
                            <PostCard
                                key={view.post.id}
                                post={view.post}
                                detail
                                onDismissPhoto={() => navigate("/")}
                                onPostUpdate={updatePost}
                                onPostDelete={() => navigate("/")}
                            />
                        </div>
                    </>
                )
            )}
        </div>
    );
}
