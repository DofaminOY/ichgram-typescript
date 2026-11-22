/** Определяет поддерживаемый формат изображения по сигнатуре байтов. */
function detectImageMime(buffer: Buffer): string | null {
    if (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
    ) {
        return "image/jpeg";
    }

    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(pngSignature)) {
        return "image/png";
    }

    if (
        buffer.length >= 16 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP" &&
        ["VP8 ", "VP8L", "VP8X"].includes(buffer.toString("ascii", 12, 16))
    ) {
        return "image/webp";
    }

    return null;
}

/** Создаёт Base64 data URL только при совпадении MIME и сигнатуры файла. */
export function imageToDataUrl(buffer: Buffer, declaredMime: string): string | null {
    const detectedMime = detectImageMime(buffer);

    if (!detectedMime || detectedMime !== declaredMime) {
        return null;
    }

    return `data:${detectedMime};base64,${buffer.toString("base64")}`;
}
