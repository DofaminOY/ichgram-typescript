import { Link } from "react-router";
import styles from "./PostCard.module.css";

/** Показывает реальную публикацию, автора и счётчики из API. */
export function PostCard({ post }) {
    const author = post.author;
    const created = new Date(post.createdAt);
    const publishedAt = Number.isNaN(created.getTime())
        ? ""
        : created.toLocaleDateString("uk-UA", {
              day: "numeric",
              month: "long",
              year: "numeric",
          });

    return (
        <article className={styles.card}>
            <header className={styles.header}>
                <Link className={styles.author} to={`/profile/${author.id}`}>
                    {author.profileImage ? (
                        <img
                            className={styles.avatar}
                            src={author.profileImage}
                            alt=""
                        />
                    ) : (
                        <span className={styles.avatarFallback} aria-hidden="true">
                            {author.username.charAt(0).toUpperCase()}
                        </span>
                    )}
                    <span>@{author.username}</span>
                </Link>
                {publishedAt && <time dateTime={post.createdAt} className={styles.date}>{publishedAt}</time>}
            </header>

            <div className={styles.media}>
                <img
                    className={styles.photo}
                    src={post.image}
                    alt={post.caption?.trim() || `Публікація користувача @${author.username}`}
                    loading="lazy"
                />
            </div>

            <div className={styles.content}>
                <p className={styles.counts}>
                    <span>{post.likesCount} вподобань</span>
                    <span>{post.commentsCount} коментарів</span>
                </p>
                {post.caption && (
                    <p className={styles.caption}>
                        <Link to={`/profile/${author.id}`} className={styles.captionAuthor}>
                            {author.username}
                        </Link>{" "}{post.caption}
                    </p>
                )}
            </div>
        </article>
    );
}
