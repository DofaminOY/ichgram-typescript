import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ApiError } from "../../api/httpClient";
import { postsApi } from "../../api/postsApi";
import { useAuth } from "../../hooks/useAuth";
import { Avatar } from "../ui/Avatar";
import { PostImageUpload } from "./PostImageUpload";
import styles from "./PostEditorDialog.module.css";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_CAPTION_LENGTH = 2200;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Создаёт или редактирует публикацию через API, используя одну форму. */
export function PostEditorDialog({ onCreated, post = null, onClose }) {
    const { token, user } = useAuth();
    const isEdit = Boolean(post);
    const [image, setImage] = useState(null);
    const [imageError, setImageError] = useState("");
    const [serverError, setServerError] = useState("");
    const [emojiOpen, setEmojiOpen] = useState(false);
    const closeRef = useRef(null);
    const {
        register,
        handleSubmit,
        setError,
        setValue,
        control,
        formState: { errors, isSubmitting },
    } = useForm({ defaultValues: { caption: post?.caption ?? "" } });

    const caption = useWatch({ control, name: "caption", defaultValue: post?.caption ?? "" });
    const captionLength = Array.from(caption ?? "").length;

    useEffect(() => {
        const previous = document.activeElement;
        closeRef.current?.focus();
        return () => previous?.focus?.();
    }, []);
    useEffect(() => {
        function handleEscape(event) {
            if (event.key === "Escape" && !isSubmitting) onClose?.();
        }
        document.addEventListener("keydown", handleEscape);
        return () => document.removeEventListener("keydown", handleEscape);
    }, [onClose, isSubmitting]);

    /** Добавляет выбранный символ в подпись, не превышая серверный лимит. */
    function insertEmoji(emoji) {
        if (Array.from(caption + emoji).length <= MAX_CAPTION_LENGTH) {
            setValue("caption", caption + emoji, { shouldDirty: true, shouldValidate: true });
        }
        setEmojiOpen(false);
    }

    /** Проверяет размер и формат до отправки; сервер повторно проверит содержимое. */
    function selectImage(nextFile) {
        setServerError("");
        if (!nextFile) {
            setImage(null);
            setImageError("");
            return;
        }
        if (!IMAGE_TYPES.includes(nextFile.type)) {
            setImage(null);
            setImageError("Choose a JPEG, PNG or WebP photo.");
            return;
        }
        if (nextFile.size > MAX_IMAGE_BYTES) {
            setImage(null);
            setImageError("The photo must not exceed 5 MiB.");
            return;
        }
        if (nextFile.size === 0) {
            setImage(null);
            setImageError("This file is empty. Choose another photo.");
            return;
        }
        setImage(nextFile);
        setImageError("");
    }

    /** Отправляет фотографию и подпись, обрабатывает ошибки API без закрытия формы. */
    async function submit(values) {
        setServerError("");
        if (!image && !isEdit) {
            setImageError("Choose a photo first.");
            return;
        }
        if (!token) {
            setServerError("Your session has expired. Please log in again.");
            return;
        }

        try {
            const payload = { image, caption: values.caption };
            const result = isEdit
                ? await postsApi.editPost(post.id, payload, token)
                : await postsApi.createPost(payload, token);
            onCreated(result.post);
        } catch (cause) {
            if (cause instanceof ApiError) {
                if (cause.fields?.caption) {
                    setError("caption", { type: "server", message: cause.fields.caption });
                }
                if (cause.status === 413) {
                    setImageError("The photo exceeds the server size limit.");
                } else if (cause.status === 415) {
                    setImageError("Unsupported image format. Choose another photo.");
                } else {
                    setServerError(cause.message || "Could not publish the post.");
                }
            } else {
                setServerError("Could not publish the post. Please try again.");
            }
        }
    }

    return (
        <form className={styles.root} onSubmit={handleSubmit(submit)} noValidate>
            <header className={styles.header}>
                <button
                    type="button"
                    ref={closeRef}
                    className={styles.close}
                    onClick={onClose}
                    disabled={isSubmitting}
                    aria-label="Close editor"
                >
                    ×
                </button>
                <h2>{isEdit ? "Edit post" : "Create new post"}</h2>
                <button className={styles.submit} type="submit" disabled={isSubmitting}>
                    {isSubmitting ? "Saving..." : isEdit ? "Done" : "Share"}
                </button>
            </header>
            <PostImageUpload
                existingImage={post?.image}
                file={image}
                onSelect={selectImage}
                disabled={isSubmitting}
                error={imageError}
            />

            <div className={styles.details}>
                <div className={styles.author}>
                    <Avatar
                        src={user?.profileImage}
                        username={user?.username}
                        size={28}
                        decorative
                    />
                    <strong>{user?.username}</strong>
                </div>
                <label className={styles.label} htmlFor="create-post-caption">
                    Caption
                </label>
                <textarea
                    id="create-post-caption"
                    className={styles.textarea}
                    rows={6}
                    placeholder="Write a caption..."
                    disabled={isSubmitting}
                    aria-invalid={Boolean(errors.caption)}
                    aria-describedby={
                        errors.caption ? "create-post-caption-error" : "create-post-caption-count"
                    }
                    {...register("caption", {
                        validate: (value) =>
                            Array.from(value).length <= MAX_CAPTION_LENGTH ||
                            "Maximum 2,200 characters.",
                    })}
                />
                <p id="create-post-caption-count" className={styles.count}>
                    {captionLength} / {MAX_CAPTION_LENGTH}
                </p>
                <div className={styles.emojiRow}>
                    <button
                        type="button"
                        className={styles.emojiButton}
                        onClick={() => setEmojiOpen((old) => !old)}
                        aria-label="Add emoji"
                        aria-expanded={emojiOpen}
                        disabled={isSubmitting}
                    >
                        <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            aria-hidden="true"
                        >
                            <circle cx="12" cy="12" r="9" />
                            <path d="M8 14c2 3 6 3 8 0M9 9h.1M15 9h.1" strokeLinecap="round" />
                        </svg>
                    </button>
                    {emojiOpen && (
                        <div className={styles.emojis} aria-label="Emoji choices">
                            {["😀", "❤️", "👍", "🎉", "😍", "✨"].map((emoji) => (
                                <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => insertEmoji(emoji)}
                                >
                                    {emoji}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                {errors.caption && (
                    <p id="create-post-caption-error" className={styles.error} role="alert">
                        {errors.caption.message}
                    </p>
                )}
                {serverError && (
                    <p className={styles.error} role="alert">
                        {serverError}
                    </p>
                )}
            </div>
        </form>
    );
}
