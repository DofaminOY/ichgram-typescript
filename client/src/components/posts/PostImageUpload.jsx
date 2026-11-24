import { useImagePreview } from "../../hooks/useImagePreview";
import styles from "./PostImageUpload.module.css";

/** Выбор фото и предпросмотр; при редактировании сохраняет текущее фото. */
export function PostImageUpload({ file, existingImage, onSelect, disabled, error }) {
    const preview = useImagePreview(file);
    const source = file ? preview : existingImage;
    function handleChange(event) {
        onSelect(event.target.files?.[0] ?? null);
        event.target.value = "";
    }
    return (
        <div className={styles.root}>
            <label className={styles.preview}>
                <input
                    className={styles.input}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleChange}
                    disabled={disabled}
                    aria-label={source ? "Replace photo" : "Choose a photo"}
                />
                {source ? (
                    <img
                        className={styles.image}
                        src={source}
                        alt="Photo preview"
                        decoding="async"
                    />
                ) : (
                    <span className={styles.placeholder}>
                        <svg
                            width="56"
                            height="56"
                            viewBox="0 0 56 56"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                        >
                            <path d="M17 43H13a10 10 0 0 1-2-19.8A17 17 0 0 1 43 23a10 10 0 0 1 0 20h-4M28 20v24m-9-15 9-9 9 9" />
                        </svg>
                        <span>{file ? "Loading preview..." : "Choose photo"}</span>
                    </span>
                )}
            </label>
            <div className={styles.controls}>
                <span>JPEG, PNG or WebP · up to 5 MiB</span>
                {file && (
                    <button
                        type="button"
                        className={styles.remove}
                        onClick={() => onSelect(null)}
                        disabled={disabled}
                    >
                        {existingImage ? "Keep original" : "Remove"}
                    </button>
                )}
                {error && (
                    <p className={styles.error} role="alert">
                        {error}
                    </p>
                )}
            </div>
        </div>
    );
}
