import { useCallback, useEffect, useRef, useState } from "react";
import { useViewState } from "../../store/useViewState";
import { storyMediaSlice } from "../../store/viewSlices";
import { storiesApi } from "../../api/storiesApi";
import { useNow } from "../../hooks/useNow";
import { formatRelativeTime } from "../../lib/formatRelativeTime";
import { Avatar } from "../ui/Avatar";
import { StoryDialog } from "./StoryDialog";
import { firstStoryIndex, STORY_DISPLAY_MS } from "./storyState";
import styles from "./Stories.module.css";

/** Загружает медиа одной истории и запускает отсчёт только после загрузки фото. */
function StorySlide({
    story,
    author,
    token,
    own,
    onViewed,
    onDeleted,
    onNext,
    onPrevious,
    onClose,
    index,
    total,
}) {
    const now = useNow(30_000);
    const [{ media, error, deleting }, { setMedia, setError, setDeleting }] =
        useViewState(storyMediaSlice);
    const [ready, setReady] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const [paused, setPaused] = useState(false);
    const alive = useRef(false);
    const marked = useRef(false);
    const deletePending = useRef(false);

    useEffect(() => {
        alive.current = true;
        const controller = new AbortController();
        storiesApi
            .get(story.id, token, controller.signal)
            .then((result) => {
                if (!controller.signal.aborted) setMedia(result.story);
            })
            .catch((cause) => {
                if (!controller.signal.aborted) setError(cause.message || "Could not load story.");
            });
        return () => {
            alive.current = false;
            controller.abort();
        };
    }, [story.id, token, setMedia, setError]);

    useEffect(() => {
        const expires = Date.parse(story.expiresAt);
        const timer = window.setTimeout(onNext, Math.max(0, expires - Date.now()));
        return () => window.clearTimeout(timer);
    }, [story.expiresAt, onNext]);

    useEffect(() => {
        if (!ready || paused || deleting) return undefined;
        // Не засчитываем время скрытой вкладки; пауза не влияет на срок жизни истории.
        let last = performance.now();
        const timer = window.setInterval(() => {
            const now = performance.now();
            const delta = Math.min(now - last, 200);
            last = now;
            if (!document.hidden) setElapsed((old) => Math.min(STORY_DISPLAY_MS, old + delta));
        }, 50);
        return () => window.clearInterval(timer);
    }, [ready, paused, deleting]);

    useEffect(() => {
        if (elapsed >= STORY_DISPLAY_MS) onNext();
    }, [elapsed, onNext]);

    /** Сервер подтверждает просмотр после фактического отображения фотографии. */
    function imageLoaded() {
        if (marked.current) return;
        marked.current = true;
        if (Date.parse(story.expiresAt) <= Date.now()) {
            onNext();
            return;
        }
        setReady(true);
        storiesApi
            .view(story.id, token)
            .then(() => onViewed(story.id))
            .catch((cause) => {
                if (alive.current) setError(cause.message || "Could not record view.");
            });
    }

    async function removeStory() {
        if (deletePending.current || !window.confirm("Delete this story?")) return;
        deletePending.current = true;
        setDeleting(true);
        try {
            await storiesApi.remove(story.id, token);
            if (alive.current) {
                onDeleted(story.id);
                onNext();
            }
        } catch (cause) {
            if (alive.current) setError(cause.message || "Could not delete story.");
        } finally {
            deletePending.current = false;
            if (alive.current) setDeleting(false);
        }
    }

    return (
        <div className={styles.viewer}>
            <header className={styles.viewerHeader}>
                <Avatar src={author.profileImage} username={author.username} size={36} />
                <div className={styles.viewerIdentity}>
                    <strong>{author.username}</strong>
                    <span>{formatRelativeTime(story.createdAt, now)}</span>
                </div>
                {own && (
                    <button type="button" onClick={removeStory} disabled={deleting}>
                        Delete
                    </button>
                )}
                <button type="button" aria-label="Close story" onClick={onClose}>
                    ×
                </button>
            </header>
            <div className={styles.media}>
                {media ? (
                    <img
                        src={media.image}
                        alt={`Story by @${author.username}`}
                        onLoad={imageLoaded}
                        onError={() => setError("Could not display story image.")}
                    />
                ) : (
                    !error && <p role="status">Loading story…</p>
                )}
                {error && (
                    <p className={styles.viewerError} role="alert">
                        {error}
                    </p>
                )}
            </div>
            <div className={styles.viewerControls}>
                <button
                    type="button"
                    aria-label="Previous story"
                    disabled={index === 0 || deleting}
                    onClick={onPrevious}
                >
                    ‹
                </button>
                <button
                    type="button"
                    aria-label={paused ? "Resume story" : "Pause story"}
                    disabled={!ready || deleting}
                    onClick={() => setPaused((old) => !old)}
                >
                    {paused ? "Play" : "Pause"}
                </button>
                <button
                    type="button"
                    aria-label={index === total - 1 ? "Finish stories" : "Next story"}
                    disabled={deleting}
                    onClick={onNext}
                >
                    ›
                </button>
            </div>
            <div
                className={styles.progress}
                aria-label="Story progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round((elapsed / STORY_DISPLAY_MS) * 100)}
            >
                {Array.from({ length: total }, (_, i) => (
                    <span className={styles.progressTrack} key={i}>
                        <span
                            style={{
                                width: `${i < index ? 100 : i === index ? (elapsed / STORY_DISPLAY_MS) * 100 : 0}%`,
                            }}
                        />
                    </span>
                ))}
            </div>
        </div>
    );
}

/** Снимок очереди не меняется при фоновом обновлении списка. */
export function StoryViewer({ group, token, own, onViewed, onDeleted, onClose }) {
    const [index, setIndex] = useState(() => firstStoryIndex(group.stories));
    const total = group.stories.length;
    const next = useCallback(() => {
        if (index + 1 >= total) onClose();
        else setIndex(index + 1);
    }, [index, total, onClose]);
    const previous = useCallback(() => setIndex((old) => Math.max(0, old - 1)), []);
    return (
        <StoryDialog label={`Stories by @${group.author.username}`} onClose={onClose} viewer>
            <StorySlide
                key={group.stories[index].id}
                story={group.stories[index]}
                author={group.author}
                token={token}
                own={own}
                onViewed={onViewed}
                onDeleted={onDeleted}
                onNext={next}
                onPrevious={previous}
                onClose={onClose}
                index={index}
                total={total}
            />
        </StoryDialog>
    );
}
