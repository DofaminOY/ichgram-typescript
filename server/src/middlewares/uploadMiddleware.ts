import type { RequestHandler } from "express";
import multer from "multer";

const maximumFileBytes = 5 * 1024 * 1024;
const configuredLimit = Number(process.env.MAX_UPLOAD_BYTES ?? maximumFileBytes);
const fileSize =
    Number.isFinite(configuredLimit) && configuredLimit > 0
        ? Math.min(configuredLimit, maximumFileBytes)
        : maximumFileBytes;

/** Хранит один файл в памяти до проверки типа и записи в MongoDB. */
export const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize, files: 1, fields: 4 },
});

/** Превращает ошибки multer в единый HTTP-формат приложения. */
export const avatarUpload: RequestHandler = (req, res, next) => {
    upload.single("profile_image")(req, res, (error: unknown) => {
        if (!error) {
            next();
            return;
        }

        if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
            res.status(413).json({
                error: { code: "FILE_TOO_LARGE", message: "Image must not exceed 5 MiB" },
            });
            return;
        }

        if (error instanceof multer.MulterError) {
            res.status(400).json({
                error: { code: "INVALID_UPLOAD", message: "Invalid profile image upload" },
            });
            return;
        }

        next(error);
    });
};
