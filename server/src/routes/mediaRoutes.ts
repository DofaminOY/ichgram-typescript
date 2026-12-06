import { Router } from "express";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";
import { parseMediaPath, signMedia } from "../services/mediaStorageService.js";

export const mediaRoutes = Router();

/** Выдаёт краткоживущую ссылку только для актуального публичного поста или аватара. */
mediaRoutes.get("/:kind/:ownerId/:file", async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    const { kind, ownerId, file } = req.params;
    const path = `/api/media/${kind}/${ownerId}/${file}`;
    const reference = parseMediaPath(path);
    // Stories доступны исключительно через существующий JWT-защищённый API.
    if (!reference || (kind !== "posts" && kind !== "avatars")) {
        res.status(404).end();
        return;
    }
    const exists =
        kind === "posts"
            ? await postModel.exists({ _id: ownerId, image: path })
            : await userModel.exists({ _id: ownerId, profileImage: path });
    if (!exists) {
        res.status(404).end();
        return;
    }
    const url = await signMedia(path, kind, ownerId);
    if (!url) {
        res.status(404).end();
        return;
    }
    res.redirect(302, url);
});
