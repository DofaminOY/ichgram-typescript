import { useState } from "react";
import placeholder from "../../assets/images/avatar-placeholder.svg";
import styles from "./Avatar.module.css";

/** Показывает реальное фото или общую SVG-заглушку без зависимости от API. */
export function Avatar({
    src,
    username = "",
    size = 40,
    className = "",
    decorative = false,
    loading = "lazy",
}) {
    const label = username ? `Profile photo of @${username}` : "Profile photo";
    // Смена src позволяет повторить загрузку новой фотографии после ошибки старой.
    const [failedSource, setFailedSource] = useState(null);
    const imageSource = src && failedSource !== src ? src : placeholder;

    return (
        <span
            className={[styles.root, className].filter(Boolean).join(" ")}
            style={{ "--avatar-size": `${size}px` }}
        >
            <img
                className={styles.image}
                src={imageSource}
                onError={() => {
                    // Не повторяем попытку загрузить битое фото и не зацикливаем fallback.
                    if (src && imageSource === src) setFailedSource(src);
                }}
                alt={decorative ? "" : label}
                loading={loading}
                decoding="async"
            />
        </span>
    );
}
