import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import type { Request, Response } from "express";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { errorMiddleware } from "../src/middlewares/errorMiddleware.js";
import { likeModel } from "../src/models/likeModel.js";
import { postModel } from "../src/models/postModel.js";
import { userModel } from "../src/models/userModel.js";

/** Проверяет передачу ошибки Express, если HTTP-заголовки уже отправлены. */
test("errors after headers are sent are forwarded to Express", () => {
    const expected = new Error("response already started");
    let forwarded: unknown;

    errorMiddleware(
        expected,
        {} as Request,
        { headersSent: true } as Response,
        (error?: unknown) => {
            forwarded = error;
        },
    );

    assert.strictEqual(forwarded, expected);
});

/** Удалённая учётная запись не может пользоваться сохранённым JWT для лайков. */
test(
    "removed account cannot like or unlike posts with an old JWT",
    { timeout: 20000 },
    async () => {
        const databaseName = `ichgram_hardening_${randomUUID().replaceAll("-", "")}`;
        process.env.MONGO_URL = `mongodb://127.0.0.1:27017/${databaseName}`;
        process.env.JWT_SECRET = "hardening-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";

        await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
        try {
            await Promise.all([userModel.init(), postModel.init(), likeModel.init()]);

            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const owner = await userModel.create({
                email: "hardening-owner@example.com",
                username: "hardening_owner",
                fullName: "Post owner",
                passwordHash,
            });
            const actor = await userModel.create({
                email: "hardening-actor@example.com",
                username: "hardening_actor",
                fullName: "Previous account",
                passwordHash,
            });
            const post = await postModel.create({
                author: owner._id,
                caption: "Test post",
                image: "data:image/png;base64,AA==",
            });

            const token = await testAccessToken(actor._id.toString());
            const url = `/api/posts/${post._id}/like`;
            const app = createApp();
            await userModel.deleteOne({ _id: actor._id });

            const likeResponse = await request(app)
                .put(url)
                .set("Authorization", `Bearer ${token}`);
            assert.equal(likeResponse.status, 401);
            assert.equal(await likeModel.countDocuments({ post: post._id }), 0);

            // Смоделируем ранее сохранённый лайк удалённого пользователя.
            await likeModel.create({ user: actor._id, post: post._id });
            const unlikeResponse = await request(app)
                .delete(url)
                .set("Authorization", `Bearer ${token}`);
            assert.equal(unlikeResponse.status, 401);
            assert.equal(await likeModel.countDocuments({ post: post._id }), 1);
        } finally {
            // Удаляем только временную тестовую базу, не затрагивая данные приложения.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
