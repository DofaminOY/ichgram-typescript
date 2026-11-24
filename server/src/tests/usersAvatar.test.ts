import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { testAccessToken } from "./sessionTestHelper.js";
import { userModel } from "../models/userModel.js";
import { imageToDataUrl } from "../utils/imageToDataUrl.js";

// Минимальный PNG используется только для тестирования загрузки.
const tinyPng = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8kZLkAAAAASUVORK5CYII=",
    "base64",
);

/** Проверяет сигнатуры и запрещает подмену MIME-заголовка. */
test("imageToDataUrl supports PNG and rejects spoofed images", () => {
    assert.equal(imageToDataUrl(tinyPng, "image/png")?.startsWith("data:image/png;base64,"), true);
    assert.equal(imageToDataUrl(tinyPng, "image/jpeg"), null);
    assert.equal(imageToDataUrl(Buffer.from("not an image"), "image/png"), null);
});

/** Проверяет сохранение аватара и ошибки загрузки без изменения других полей. */
test("PATCH /users/me uploads an avatar securely", { timeout: 20000 }, async () => {
    const databaseName = `ichgram_avatar_${randomUUID().replaceAll("-", "")}`;
    const uri = `mongodb://127.0.0.1:27017/${databaseName}`;
    process.env.MONGO_URL = uri;
    process.env.JWT_SECRET = "avatar-test-secret-not-for-production";
    process.env.JWT_EXPIRES_IN = "1d";

    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

    try {
        await userModel.init();
        const passwordHash = await bcrypt.hash("TestPassword123!", 4);
        const user = await userModel.create({
            email: "avatar@example.com",
            username: "avatar_owner",
            fullName: "Avatar Owner",
            passwordHash,
        });

        const token = await testAccessToken(user._id.toString());
        const app = createApp();

        const success = await request(app)
            .patch("/api/users/me")
            .set("Authorization", `Bearer ${token}`)
            .field("bio", "New biography")
            .attach("profile_image", tinyPng, { filename: "avatar.png", contentType: "image/png" });

        assert.equal(success.status, 200);
        assert.equal(success.body.data.user.bio, "New biography");
        assert.equal(success.body.data.user.profileImage, imageToDataUrl(tinyPng, "image/png"));
        assert.equal(success.body.data.user.email, undefined);
        assert.equal(success.body.data.user.passwordHash, undefined);

        const invalid = await request(app)
            .patch("/api/users/me")
            .set("Authorization", `Bearer ${token}`)
            .field("bio", "Should not change")
            .attach("profile_image", Buffer.from("plain text"), {
                filename: "fake.png",
                contentType: "image/png",
            });

        assert.equal(invalid.status, 415);
        assert.equal(invalid.body.error.code, "UNSUPPORTED_IMAGE_TYPE");

        const tooLarge = await request(app)
            .patch("/api/users/me")
            .set("Authorization", `Bearer ${token}`)
            .attach("profile_image", Buffer.alloc(5 * 1024 * 1024 + 1), {
                filename: "large.png",
                contentType: "image/png",
            });

        assert.equal(tooLarge.status, 413);
        assert.equal(tooLarge.body.error.code, "FILE_TOO_LARGE");

        const saved = await userModel.findById(user._id);
        assert.equal(saved?.bio, "New biography");
        assert.equal(saved?.profileImage, imageToDataUrl(tinyPng, "image/png"));
    } finally {
        // Удаляем только временную тестовую базу.
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
