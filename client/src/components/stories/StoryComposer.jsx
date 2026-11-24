import { useEffect, useRef, useState } from "react";
import { storiesApi } from "../../api/storiesApi";
import { StoryDialog } from "./StoryDialog";
import styles from "./Stories.module.css";

/** Выбирает фото и отправляет его только после явного подтверждения. */
export function StoryComposer({ token, onClose, onCreated }) {
    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState("");
    const [ready, setReady] = useState(false);
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);
    const busy = useRef(false);
    const alive = useRef(false);
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);
    useEffect(
        () => () => {
            if (preview) URL.revokeObjectURL(preview);
        },
        [preview],
    );

    function select(event) {
        const chosen = event.target.files?.[0];
        event.target.value = "";
        if (!chosen) return;
        setFile(null);
        setPreview("");
        setReady(false);
        setError("");
        if (
            !["image/jpeg", "image/png", "image/webp"].includes(chosen.type) ||
            chosen.size > 5 * 1024 * 1024 ||
            !chosen.size
        ) {
            setError("Choose a JPEG, PNG or WebP image up to 5 MiB.");
            return;
        }
        setFile(chosen);
        setPreview(URL.createObjectURL(chosen));
    }
    async function publish() {
        if (!file || !ready || busy.current) return;
        busy.current = true;
        setPending(true);
        setError("");
        try {
            await storiesApi.create(file, token);
            if (alive.current) onCreated();
        } catch (cause) {
            if (alive.current) setError(cause.message || "Could not publish story.");
        } finally {
            busy.current = false;
            if (alive.current) setPending(false);
        }
    }
    function cancel() {
        if (!busy.current) onClose();
    }
    return (
        <StoryDialog label="Create story" onClose={cancel}>
            <div className={styles.composer}>
                <header>
                    <h2>Create story</h2>
                    <button
                        type="button"
                        aria-label="Close story editor"
                        disabled={pending}
                        onClick={cancel}
                    >
                        ×
                    </button>
                </header>
                <div className={styles.preview}>
                    {preview ? (
                        <img
                            src={preview}
                            alt="Story preview"
                            onLoad={() => setReady(true)}
                            onError={() => {
                                setReady(false);
                                setError("Could not read image.");
                            }}
                        />
                    ) : (
                        <p>Choose a photo to share for 24 hours.</p>
                    )}
                </div>
                <label className={styles.fileLabel}>
                    Choose photo
                    <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={pending}
                        onChange={select}
                    />
                </label>
                {error && (
                    <p role="alert" className={styles.error}>
                        {error}
                    </p>
                )}
                <button
                    type="button"
                    className={styles.publish}
                    disabled={!ready || pending}
                    onClick={publish}
                >
                    {pending ? "Sharing…" : "Share story"}
                </button>
            </div>
        </StoryDialog>
    );
}
