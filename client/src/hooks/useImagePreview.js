import { useEffect, useState } from "react";

/**
 * Создаёт URL для предпросмотра изображения.
 * Освобождает временный URL при смене файла или удалении компонента.
 */
export function useImagePreview(file) {
    const [preview, setPreview] = useState(null);

    useEffect(() => {
        if (!file) {
            return;
        }

        const url = URL.createObjectURL(file);
        const image = new Image();

        // Обновляем состояние после загрузки изображения браузером.
        const handleLoad = () => {
            setPreview({ file, url });
        };

        image.addEventListener("load", handleLoad);
        image.src = url;

        // Отписываемся от события и освобождаем временный URL.
        return () => {
            image.removeEventListener("load", handleLoad);
            URL.revokeObjectURL(url);
        };
    }, [file]);

    return preview?.file === file ? preview.url : null;
}
