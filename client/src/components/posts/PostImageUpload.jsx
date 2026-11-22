import { useImagePreview } from "../../hooks/useImagePreview";
import styles from "./PostImageUpload.module.css";

/** Позволяет выбрать одну фотографию и показывает её перед публикацией. */
export function PostImageUpload({ file, onSelect, disabled, error }) {
    const preview = useImagePreview(file);

    /** Передаёт новый файл и сбрасывает input для повторного выбора того же файла. */
    function handleChange(event) {
        onSelect(event.target.files?.[0] ?? null);
        event.target.value = "";
    }

    return (
        <div className={styles.root}>
            <div className={styles.preview}>
                {file && preview ? (
                    <img className={styles.image} src={preview} alt="Photo preview" />
                ) : (
                    <div className={styles.placeholder}>
                        <span aria-hidden="true" className={styles.symbol}>▧</span>
                        <span>{file ? "Loading preview..." : "Your photo will appear here"}</span>
                    </div>
                )}
            </div>

            <div className={styles.controls}>
                <label className={styles.choose}>
                    <input
                        className={styles.input}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleChange}
                        disabled={disabled}
                        aria-label={file ? "Replace photo" : "Choose a photo"}
                    />
                    {file ? "Replace photo" : "Choose photo"}
                </label>
                {file && (
                    <button className={styles.remove} type="button" onClick={() => onSelect(null)} disabled={disabled}>
                        Remove
                    </button>
                )}
            </div>

            {file && <p className={styles.fileName}>{file.name}</p>}
            <p className={styles.hint}>JPEG, PNG or WebP · up to 5 MiB</p>
            {error && <p className={styles.error} role="alert">{error}</p>}
        </div>
    );
}
