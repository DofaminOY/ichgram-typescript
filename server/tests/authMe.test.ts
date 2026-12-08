import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { signAccessToken, verifyAccessToken } from "../src/config/jwt.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { userModel } from "../src/models/userModel.js";

/** Проверяет подпись JWT и защиту от подделки без подключения к базе. */
test("JWT verifies a valid subject and rejects malformed tokens", () => {
    process.env.MONGO_URL = "mongodb://127.0.0.1:27017/ichgram_jwt_test";

    const secret = "jwt-test-secret-only-not-for-production";
    process.env.JWT_SECRET = secret;
    process.env.JWT_EXPIRES_IN = "1d";

    const userId = "507f1f77bcf86cd799439011";
    const token = signAccessToken(userId, "507f1f77bcf86cd799439012");

    assert.equal(verifyAccessToken(token), userId);
    assert.equal(verifyAccessToken("invalid.token.value"), null);
    assert.equal(verifyAccessToken(jwt.sign({ sub: "wrong-id" }, secret)), null);
    assert.equal(verifyAccessToken(jwt.sign({ sub: userId }, "wrong-secret")), null);
    assert.equal(verifyAccessToken(jwt.sign({ sub: userId }, secret, { expiresIn: -1 })), null);
});

/** Проверяет форму Authorization без запросов к MongoDB. */
test("GET /auth/me rejects missing and malformed authorization headers", async () => {
    const app = createApp();

    const missing = await request(app).get("/api/auth/me");
    assert.equal(missing.status, 401);
    assert.equal(missing.body.error.code, "UNAUTHORIZED");

    const wrongScheme = await request(app).get("/api/auth/me").set("Authorization", "Basic token");

    assert.equal(wrongScheme.status, 401);

    const malformed = await request(app).get("/api/auth/me").set("Authorization", "Bearer abc def");

    assert.equal(malformed.status, 401);
});

/** Проверяет маршрут /me на пользователе из отдельной временной базы. */
test(
    "GET /auth/me returns only the current user and rejects removed accounts",
    { timeout: 20000 },
    async () => {
        const testDatabaseName = `ichgram_me_test_${randomUUID().replaceAll("-", "")}`;
        const testUri = `mongodb://127.0.0.1:27017/${testDatabaseName}`;

        process.env.MONGO_URL = testUri;
        process.env.JWT_SECRET = "me-test-secret-only-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";

        await mongoose.connect(testUri, { serverSelectionTimeoutMS: 5000 });

        try {
            await userModel.init();

            const user = await userModel.create({
                email: "me@example.com",
                username: "me_user",
                fullName: "Current User",
                passwordHash: await bcrypt.hash("Test password 123", 12),
            });

            const token = await testAccessToken(user._id.toString());
            const app = createApp();

            const response = await request(app)
                .get("/api/auth/me")
                .set("Authorization", `Bearer ${token}`);

            assert.equal(response.status, 200);
            assert.equal(response.body.data.user.id, user._id.toString());
            assert.equal(response.body.data.user.username, "me_user");
            assert.equal(response.body.data.user.passwordHash, undefined);
            assert.equal(response.body.data.user.email, undefined);
            assert.equal(response.body.data.token, undefined);

            await userModel.findByIdAndDelete(user._id);

            const deletedUserResponse = await request(app)
                .get("/api/auth/me")
                .set("Authorization", `Bearer ${token}`);

            assert.equal(deletedUserResponse.status, 401);
            assert.equal(deletedUserResponse.body.error.code, "INVALID_TOKEN");
        } finally {
            // Удаляем только базу, созданную этим тестом.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
