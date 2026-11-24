export const AVATAR_SIZE = 512;
export const MAX_AVATAR_ZOOM = 4;

/** Вычисляет квадрат кадрирования в пикселях исходного изображения. */
export function cropGeometry(width, height, zoom = 1, center = { x: 0.5, y: 0.5 }) {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        throw new Error("Invalid image dimensions.");
    }
    const safeZoom = Math.min(MAX_AVATAR_ZOOM, Math.max(1, Number.isFinite(zoom) ? zoom : 1));
    const size = Math.min(width, height) / safeZoom;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const x = clamp(
        (Number.isFinite(center.x) ? center.x : 0.5) * width - size / 2,
        0,
        width - size,
    );
    const y = clamp(
        (Number.isFinite(center.y) ? center.y : 0.5) * height - size / 2,
        0,
        height - size,
    );
    return { x, y, size, center: { x: (x + size / 2) / width, y: (y + size / 2) / height } };
}

/** Формирует квадратный PNG; круглая маска применяется только в интерфейсе. */
export async function createAvatarFile(image, crop) {
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image editing is not available in this browser.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, crop.x, crop.y, crop.size, crop.size, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
            (result) => (result ? resolve(result) : reject(new Error("Could not crop the photo."))),
            "image/png",
        );
    });
    return new File([blob], "avatar.png", { type: "image/png" });
}
