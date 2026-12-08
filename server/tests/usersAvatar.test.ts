import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { userModel } from "../src/models/userModel.js";
import { imageToDataUrl } from "../src/utils/imageToDataUrl.js";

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

/** Проверяет удаление фото, права владельца и очистку S3 без сетевых запросов. */
test(
    "avatar removal clears only the authenticated profile and cleans up its own S3 object",
    { timeout: 20000 },
    async (t) => {
        const databaseName = `ichgram_avatar_remove_${randomUUID().replaceAll("-", "")}`;
        const uri = `mongodb://127.0.0.1:27017/${databaseName}`;
        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "avatar-remove-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        const previousEnv = {
            STORAGE_PROVIDER: process.env.STORAGE_PROVIDER,
            S3_BUCKET: process.env.S3_BUCKET,
            AWS_REGION: process.env.AWS_REGION,
        };
        process.env.STORAGE_PROVIDER = "base64";
        delete process.env.S3_BUCKET;
        delete process.env.AWS_REGION;
        const image = imageToDataUrl(tinyPng, "image/png")!;
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
        try {
            await userModel.init();
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const owner = await userModel.create({
                email: "remove@example.com",
                username: "remove_owner",
                fullName: "Owner",
                bio: "Keep me",
                passwordHash,
                profileImage: image,
            });
            const other = await userModel.create({
                email: "other@example.com",
                username: "remove_other",
                fullName: "Other",
                passwordHash,
                profileImage: image,
            });
            const id = owner._id.toString();
            const token = await testAccessToken(id);
            const app = createApp();
            const patch = () =>
                request(app).patch("/api/users/me").set("Authorization", `Bearer ${token}`);

            assert.equal(
                (await request(app).patch("/api/users/me").send({ remove_profile_image: true }))
                    .status,
                401,
            );
            assert.equal(
                (await patch().send({ remove_profile_image: true, _id: other._id.toString() }))
                    .status,
                400,
            );
            assert.equal((await patch().send({ remove_profile_image: "false" })).status, 400);
            assert.equal(
                (
                    await patch()
                        .field("remove_profile_image", "true")
                        .attach("profile_image", tinyPng, {
                            filename: "avatar.png",
                            contentType: "image/png",
                        })
                ).status,
                400,
            );
            assert.equal(
                (await patch().send({ username: other.username, remove_profile_image: true }))
                    .status,
                409,
            );
            assert.equal((await userModel.findById(id))?.profileImage, image);

            const removed = await patch()
                .field("username", owner.username)
                .field("website", "")
                .field("bio", "Keep me")
                .field("remove_profile_image", "true");
            assert.equal(removed.status, 200);
            assert.equal(removed.body.data.user.profileImage, null);
            assert.equal(removed.body.data.user.bio, "Keep me");
            assert.equal((await userModel.findById(id))?.profileImage, null);
            assert.equal(
                (await request(app).get(`/api/users/${id}`)).body.data.user.profileImage,
                null,
            );
            assert.equal((await patch().send({ remove_profile_image: true })).status, 200);
            assert.equal((await userModel.findById(other._id))?.profileImage, image);
            const upload = await patch().attach("profile_image", tinyPng, {
                filename: "avatar.png",
                contentType: "image/png",
            });
            assert.equal(upload.status, 200);
            assert.equal(upload.body.data.user.profileImage, image);

            // Подменяем только отправку команды AWS; реальный bucket не используется.
            process.env.STORAGE_PROVIDER = "s3";
            process.env.S3_BUCKET = "ichgram-test-only";
            process.env.AWS_REGION = "eu-north-1";
            const file = `${randomUUID()}.png`;
            const path = `/api/media/avatars/${id}/${file}`;
            await userModel.findByIdAndUpdate(id, { profileImage: path });
            const deletedKeys: string[] = [];
            t.mock.method(S3Client.prototype, "send", async (command: unknown) => {
                assert.ok(command instanceof DeleteObjectCommand);
                assert.equal(command.input.Bucket, "ichgram-test-only");
                assert.equal((await userModel.findById(id))?.profileImage, null);
                deletedKeys.push(command.input.Key!);
                return {};
            });
            assert.equal(
                (await patch().send({ remove_profile_image: true, username: other.username }))
                    .status,
                409,
            );
            assert.deepEqual(deletedKeys, []);
            assert.equal((await userModel.findById(id))?.profileImage, path);
            assert.equal((await patch().send({ remove_profile_image: true })).status, 200);
            assert.deepEqual(deletedKeys, [`ichgram/avatars/${id}/${file}`]);
            assert.equal((await request(app).get(path)).status, 404);
            assert.equal((await patch().send({ remove_profile_image: true })).status, 200);
            assert.equal(deletedKeys.length, 1);
            assert.equal((await userModel.findById(other._id))?.profileImage, image);
        } finally {
            t.mock.restoreAll();
            for (const [key, value] of Object.entries(previousEnv)) {
                if (value === undefined) delete process.env[key];
                else process.env[key] = value;
            }
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
