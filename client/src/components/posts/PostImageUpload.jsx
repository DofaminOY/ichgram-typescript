import { useImagePreview } from "../../hooks/useImagePreview";
import uploadPhoto from "../../assets/icons/upload-photo.webp";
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
                        <img
                            src={uploadPhoto}
                            width={55}
                            height={43}
                            alt=""
                            aria-hidden="true"
                        />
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
