import styles from "./PostGrid.module.css";

/** Показывает изображения сеткой и передаёт выбранную публикацию странице. */
export function PostGrid({ posts, onPostSelect }) {
    return (
        <div className={styles.root} aria-label="Explore photo grid">
            {posts.map((post) => (
                <button
                    type="button"
                    key={post.id}
                    className={styles.item}
                    onClick={() => onPostSelect(post)}
                    aria-label={`Open post by @${post.author.username}`}
                >
                    <img
                        className={styles.image}
                        src={post.image}
                        alt={post.caption?.trim() || `Post by @${post.author.username}`}
                        loading="lazy"
                        decoding="async"
                    />
                </button>
            ))}
        </div>
    );
}
