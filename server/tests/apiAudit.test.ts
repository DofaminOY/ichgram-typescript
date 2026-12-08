import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { userModel } from "../src/models/userModel.js";
import { postModel } from "../src/models/postModel.js";
import { likeModel } from "../src/models/likeModel.js";

/** Проверяет, что ошибки JSON не маскируются под внутренние ошибки сервера. */
test("invalid JSON returns 400 and oversized JSON returns 413", async () => {
    const app = createApp();

    const malformed = await request(app)
        .post("/api/auth/login")
        .set("Content-Type", "application/json")
        .send('{"identifier":');
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, "INVALID_JSON");
    assert.equal(malformed.body.error.stack, undefined);

    const oversized = await request(app)
        .post("/api/auth/login")
        .send({ identifier: "x".repeat(1_100_000), password: "p" });
    assert.equal(oversized.status, 413);
    assert.equal(oversized.body.error.code, "PAYLOAD_TOO_LARGE");
});

/** Публичный профиль доступен гостю, а JWT добавляет isOwner и isLiked. */
test("profile posts return correct viewer flags", { timeout: 20000 }, async () => {
    const databaseName = `ichgram_audit_${randomUUID().replaceAll("-", "")}`;
    process.env.MONGO_URL = `mongodb://127.0.0.1:27017/${databaseName}`;
    process.env.JWT_SECRET = "audit-test-secret-not-for-production";
    process.env.JWT_EXPIRES_IN = "1d";

    await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
    try {
        await Promise.all([userModel.init(), postModel.init(), likeModel.init()]);
        const passwordHash = await bcrypt.hash("TestPassword123!", 4);
        const owner = await userModel.create({
            email: "auditowner@example.com",
            username: "audit_owner",
            fullName: "Audit Owner",
            passwordHash,
        });
        const visitor = await userModel.create({
            email: "auditvisitor@example.com",
            username: "audit_visitor",
            fullName: "Audit Visitor",
            passwordHash,
        });
        const post = await postModel.create({
            author: owner._id,
            caption: "Audit photo",
            image: "data:image/png;base64,AA==",
        });
        await likeModel.create({ user: visitor._id, post: post._id });

        const app = createApp();
        const url = `/api/users/${owner._id}/posts`;

        const guest = await request(app).get(url);
        assert.equal(guest.status, 200);
        assert.equal(guest.body.data.posts[0].isOwner, false);
        assert.equal(guest.body.data.posts[0].isLiked, false);

        const ownerToken = await testAccessToken(owner._id.toString());
        const ownerResult = await request(app)
            .get(url)
            .set("Authorization", `Bearer ${ownerToken}`);
        assert.equal(ownerResult.status, 200);
        assert.equal(ownerResult.body.data.posts[0].isOwner, true);
        assert.equal(ownerResult.body.data.posts[0].isLiked, false);

        const visitorToken = await testAccessToken(visitor._id.toString());
        const visitorResult = await request(app)
            .get(url)
            .set("Authorization", `Bearer ${visitorToken}`);
        assert.equal(visitorResult.status, 200);
        assert.equal(visitorResult.body.data.posts[0].isOwner, false);
        assert.equal(visitorResult.body.data.posts[0].isLiked, true);

        const invalidToken = await request(app)
            .get(url)
            .set("Authorization", "Bearer invalid-token");
        assert.equal(invalidToken.status, 401);
    } finally {
        // Удаляем только временную тестовую базу.
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
