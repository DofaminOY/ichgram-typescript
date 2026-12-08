import { useParams } from "react-router";
import { PostDetailsDialog } from "../components/posts/PostDetailsDialog";
import { PostGrid } from "../components/posts/PostGrid";
import { ProfileHeader } from "../components/profile/ProfileHeader";
import { LogoutButton } from "../components/auth/LogoutButton";
import { useAuth } from "../hooks/useAuth";
import { useProfilePage } from "../hooks/profile/useProfilePage";
import styles from "./ProfilePage.module.css";

/** Собирает экран собственного или чужого профиля из существующих компонентов. */
export function ProfilePage() {
    const { userId } = useParams();
    const { user, token } = useAuth();
    const profileId = userId === "me" ? user?.id : userId;
    const {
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
    } = useProfilePage({ profileId, viewerId: user?.id, token });

    return (
        <div className={styles.page}>
            <section
                className={styles.content}
                aria-label="User profile"
                inert={Boolean(selectedPost)}
                data-own-profile={isSelf ? "true" : undefined}
            >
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
                                    onPostSelect={selectPost}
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
                onClose={closePost}
                historyModal
                onPostUpdate={updatePost}
                onPostDelete={deletePost}
            />
        </div>
    );
}
