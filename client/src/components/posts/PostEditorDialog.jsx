import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ApiError } from "../../api/httpClient";
import { postsApi } from "../../api/postsApi";
import { useAuth } from "../../hooks/useAuth";
import { PostImageUpload } from "./PostImageUpload";
import styles from "./PostEditorDialog.module.css";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_CAPTION_LENGTH = 2200;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Создаёт публикацию через API и сообщает макету об успешном сохранении. */
export function PostEditorDialog({ onCreated }) {
    const { token } = useAuth();
    const [image, setImage] = useState(null);
    const [imageError, setImageError] = useState("");
    const [serverError, setServerError] = useState("");
    const {
        register,
        handleSubmit,
        setError,
        control,
        formState: { errors, isSubmitting },
    } = useForm({ defaultValues: { caption: "" } });

    const caption = useWatch({ control, name: "caption", defaultValue: "" });
    const captionLength = Array.from(caption ?? "").length;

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
            setImageError("Оберіть фотографію JPEG, PNG або WebP.");
            return;
        }
        if (nextFile.size > MAX_IMAGE_BYTES) {
            setImage(null);
            setImageError("Розмір фотографії не повинен перевищувати 5 МіБ.");
            return;
        }
        if (nextFile.size === 0) {
            setImage(null);
            setImageError("Файл порожній. Оберіть іншу фотографію.");
            return;
        }
        setImage(nextFile);
        setImageError("");
    }

    /** Отправляет фотографию и подпись, обрабатывает ошибки API без закрытия формы. */
    async function submit(values) {
        setServerError("");
        if (!image) {
            setImageError("Спочатку оберіть фотографію.");
            return;
        }
        if (!token) {
            setServerError("Сесія завершилася. Увійдіть знову.");
            return;
        }

        try {
            const result = await postsApi.createPost({ image, caption: values.caption }, token);
            onCreated(result.post);
        } catch (cause) {
            if (cause instanceof ApiError) {
                if (cause.fields?.caption) {
                    setError("caption", { type: "server", message: cause.fields.caption });
                }
                if (cause.status === 413) {
                    setImageError("Розмір фотографії перевищує обмеження сервера.");
                } else if (cause.status === 415) {
                    setImageError("Сервер не розпізнав формат фотографії. Оберіть іншу.");
                } else {
                    setServerError(cause.message || "Не вдалося опублікувати допис.");
                }
            } else {
                setServerError("Не вдалося опублікувати допис. Спробуйте ще раз.");
            }
        }
    }

    return (
        <form className={styles.root} onSubmit={handleSubmit(submit)} noValidate>
            <PostImageUpload file={image} onSelect={selectImage} disabled={isSubmitting} error={imageError} />

            <div className={styles.details}>
                <label className={styles.label} htmlFor="create-post-caption">Опис публікації</label>
                <textarea
                    id="create-post-caption"
                    className={styles.textarea}
                    rows={6}
                    placeholder="Розкажіть про цю фотографію..."
                    disabled={isSubmitting}
                    aria-invalid={Boolean(errors.caption)}
                    aria-describedby={errors.caption ? "create-post-caption-error" : "create-post-caption-count"}
                    {...register("caption", {
                        validate: (value) => Array.from(value).length <= MAX_CAPTION_LENGTH
                            || "Максимум 2200 символів.",
                    })}
                />
                <p id="create-post-caption-count" className={styles.count}>
                    {captionLength} / {MAX_CAPTION_LENGTH}
                </p>
                {errors.caption && <p id="create-post-caption-error" className={styles.error} role="alert">{errors.caption.message}</p>}
                {serverError && <p className={styles.error} role="alert">{serverError}</p>}

                <p className={styles.note}>Після публікації фотографія з’явиться в Home.</p>
                <button className={styles.submit} type="submit" disabled={isSubmitting}>
                    {isSubmitting ? "Публікуємо..." : "Опублікувати"}
                </button>
            </div>
        </form>
    );
}
