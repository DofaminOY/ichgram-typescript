import type { RequestHandler } from "express";
import multer from "multer";
import { upload } from "./uploadMiddleware.js";

/** Принимает одно изображение поста и переводит ошибки multer в API-ответы. */
export const postImageUpload: RequestHandler = (req, res, next) => {
    upload.single("image")(req, res, (error: unknown) => {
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
                error: { code: "INVALID_UPLOAD", message: "Invalid post image upload" },
            });
            return;
        }

        next(error);
    });
};
