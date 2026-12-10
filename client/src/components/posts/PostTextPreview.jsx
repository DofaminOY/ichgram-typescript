import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import styles from "./PostCard.module.css";

/** Ограничивает текст двумя строками, измеряя реальное переполнение. */
export function PostTextPreview({ author, text, onMore }) {
    const ref = useRef(null);
    const [expanded, setExpanded] = useState(false);
    const [overflow, setOverflow] = useState(false);
    useEffect(() => {
        if (expanded) return undefined;
        const element = ref.current;
        if (!element) return undefined;
        let active = true;
        const measure = () => {
            if (active) setOverflow(element.scrollHeight > element.clientHeight + 1);
        };
        const frame = requestAnimationFrame(measure);
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
        observer?.observe(element);
        window.addEventListener("resize", measure);
        void document.fonts?.ready.then(measure);
        return () => {
            active = false;
            cancelAnimationFrame(frame);
            observer?.disconnect();
            window.removeEventListener("resize", measure);
        };
    }, [text, author?.username, expanded]);

    return (
        <div className={styles.previewText}>
            <div ref={ref} className={expanded ? styles.expandedText : styles.clampedText}>
                {author ? (
                    <Link to={`/profile/${author.id}`} className={styles.captionAuthor}>
                        {author.username}
                    </Link>
                ) : (
                    <strong>Deleted user</strong>
                )}{" "}
                {text}
            </div>
            {(overflow || expanded) && (
                <button
                    type="button"
                    className={styles.previewLink}
                    aria-label={
                        onMore
                            ? "Read full comment"
                            : expanded
                              ? "Show less caption"
                              : "Read full caption"
                    }
                    aria-expanded={onMore ? undefined : expanded}
                    onClick={onMore ?? (() => setExpanded((value) => !value))}
                >
                    {expanded ? "less" : "more"}
                </button>
            )}
        </div>
    );
}
