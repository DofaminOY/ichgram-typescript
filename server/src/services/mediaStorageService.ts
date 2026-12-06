import { randomUUID } from "node:crypto";
import {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { detectImageMime, imageToDataUrl } from "../utils/imageToDataUrl.js";

export type MediaKind = "posts" | "avatars" | "stories";
type MediaConfig = { provider: "base64" | "s3"; bucket: string; region: string };
const mediaPattern =
    /^\/api\/media\/(posts|avatars|stories)\/([a-f0-9]{24})\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:jpg|png|webp))$/;
const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
};
let client: S3Client | undefined;
let clientRegion: string | undefined;

/** Проверяет настройки хранилища; Base64 остаётся безопасным режимом по умолчанию. */
export function loadMediaConfig(): MediaConfig {
    const provider = process.env.STORAGE_PROVIDER?.trim() || "base64";
    const bucket = process.env.S3_BUCKET?.trim() || "";
    const region = process.env.AWS_REGION?.trim() || "";
    if (provider !== "base64" && provider !== "s3") throw new Error("Invalid STORAGE_PROVIDER");
    if ((provider === "s3" || bucket) && (!bucket || !region)) {
        throw new Error("Set S3_BUCKET and AWS_REGION together");
    }
    return { provider, bucket, region };
}

/** Использует стандартную цепочку AWS SDK, в production — IAM Role EC2. */
function s3() {
    const { bucket, region } = loadMediaConfig();
    if (!bucket || !region) throw new Error("S3 storage is not configured");
    if (!client || clientRegion !== region) {
        client = new S3Client({ region, maxAttempts: 3 });
        clientRegion = region;
    }
    return { client, bucket };
}

/** Разбирает только созданную приложением ссылку, не произвольный URL. */
export function parseMediaPath(value: string | null | undefined) {
    const match = typeof value === "string" ? mediaPattern.exec(value) : null;
    if (!match) return null;
    return {
        kind: match[1] as MediaKind,
        ownerId: match[2]!,
        key: `ichgram/${match[1]}/${match[2]}/${match[3]}`,
    };
}

/** Сохраняет проверенное изображение и возвращает прежний строковый формат поля API. */
export async function storeImage(
    buffer: Buffer,
    mime: string,
    kind: MediaKind,
    ownerId: string,
): Promise<string | null> {
    if (detectImageMime(buffer) !== mime || !extensions[mime]) return null;
    if (loadMediaConfig().provider === "base64") return imageToDataUrl(buffer, mime);
    if (!/^[a-f0-9]{24}$/.test(ownerId)) throw new Error("Invalid media owner ID");
    const path = `/api/media/${kind}/${ownerId}/${randomUUID()}.${extensions[mime]}`;
    const reference = parseMediaPath(path)!;
    const { client: storage, bucket } = s3();
    // Уникальный ключ исключает перезапись файла при параллельных запросах.
    await storage.send(
        new PutObjectCommand({
            Bucket: bucket,
            Key: reference.key,
            Body: buffer,
            ContentType: mime,
            CacheControl: "private, no-store",
            ServerSideEncryption: "AES256",
        }),
    );
    return path;
}

/** Подписывает чтение из закрытого bucket; ссылки не сохраняются в MongoDB. */
export async function signMedia(
    value: string,
    kind: MediaKind,
    ownerId: string,
    expiresAt?: Date,
): Promise<string | null> {
    const reference = parseMediaPath(value);
    if (!reference) return value; // Старые Base64 остаются совместимыми.
    if (reference.kind !== kind || reference.ownerId !== ownerId) return null;
    const signingDate = new Date();
    const expiresIn = expiresAt
        ? Math.min(60, Math.floor((expiresAt.getTime() - signingDate.getTime()) / 1000))
        : 300;
    if (expiresIn < 1) return null;
    const { client: storage, bucket } = s3();
    const url = await getSignedUrl(
        storage,
        new GetObjectCommand({ Bucket: bucket, Key: reference.key }),
        { expiresIn, signingDate },
    );
    return expiresAt && expiresAt.getTime() <= Date.now() ? null : url;
}

/** Удаляет только собственный S3-объект после подтверждённого изменения в MongoDB. */
export async function removeStoredImage(
    value: string | null | undefined,
    kind: MediaKind,
    ownerId: string,
): Promise<void> {
    const reference = parseMediaPath(value);
    if (!reference || reference.kind !== kind || reference.ownerId !== ownerId) return;
    try {
        const { client: storage, bucket } = s3();
        await storage.send(new DeleteObjectCommand({ Bucket: bucket, Key: reference.key }));
    } catch {
        // Ошибка очистки не отменяет уже подтверждённое изменение документа.
        // Не выводим подписанные URL, credentials или данные изображения в журнал.
        console.warn(`Media cleanup failed: ${reference.key}`);
    }
}
