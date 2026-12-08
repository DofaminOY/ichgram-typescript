import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import express from "express";
import { createApp } from "../src/app.js";
import { userModel } from "../src/models/userModel.js";
import { sessionModel } from "../src/models/sessionModel.js";
import { createSession } from "../src/services/sessionService.js";
import {
    validateForgotPassword,
    validateResetPassword,
} from "../src/validators/passwordResetValidators.js";
import { passwordResetRateLimit } from "../src/middlewares/passwordResetRateLimit.js";
import { createPasswordResetLink } from "../src/services/passwordResetMailService.js";

/** Проверяем формат, отсутствие NoSQL-объектов и предел bcrypt в байтах. */
test("password recovery validates identifiers, token and UTF-8 password length", () => {
    assert.deepEqual(validateForgotPassword({ identifier: "  TEST@Example.com " }), {
        identifier: "test@example.com",
    });
    assert.equal(validateForgotPassword({ identifier: { $ne: null } }), null);
    assert.equal(validateForgotPassword({ identifier: "abc", email: "else@example.com" }), null);
    const token = "a".repeat(64);
    assert.equal(validateResetPassword({ token, password: "ї".repeat(37) }).valid, false);
    assert.equal(validateResetPassword({ token, password: " pass word " }).valid, true);
    assert.equal(
        validateResetPassword({ token: { $ne: null }, password: "correct password" }).valid,
        false,
    );
    assert.equal(
        validateResetPassword({ token, password: "correct password", userId: "other" }).valid,
        false,
    );
    const link = new URL(createPasswordResetLink(token));
    assert.equal(link.pathname, "/reset-password/new");
    assert.equal(link.search, "");
    assert.equal(new URLSearchParams(link.hash.slice(1)).get("token"), token);
});

test("recovery without SMTP returns 503 instead of claiming email delivery", async () => {
    const previous = process.env.SMTP_HOST;
    delete process.env.SMTP_HOST;
    try {
        const result = await request(createApp())
            .post("/api/auth/forgot-password")
            .send({ identifier: "reset@example.com" });
        assert.equal(result.status, 503);
        assert.equal(result.body.error.code, "RESET_UNAVAILABLE");
    } finally {
        if (previous !== undefined) process.env.SMTP_HOST = previous;
    }
});

test("password reset rate limiter returns 429 and Retry-After", async () => {
    const app = express();
    app.post("/reset", passwordResetRateLimit(2), (_req, res) => {
        res.sendStatus(204);
    });
    assert.equal((await request(app).post("/reset")).status, 204);
    assert.equal((await request(app).post("/reset")).status, 204);
    const limited = await request(app).post("/reset").set("X-Forwarded-For", "192.0.2.1");
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers["retry-after"]) > 0);
});

test(
    "recovery is atomic, expires, hides account existence and revokes existing sessions",
    { timeout: 30000 },
    async () => {
        process.env.MONGO_URL = `mongodb://127.0.0.1:27017/ichgram_reset_${randomUUID().replaceAll("-", "")}`;
        process.env.JWT_SECRET = "local-password-reset-test-secret-not-for-production";
        process.env.CLIENT_URL = "http://localhost:5173";
        await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
        try {
            await userModel.init();
            const app = createApp();
            const mail: { email: string; link: string }[] = [];
            app.set("passwordResetMailer", async (email: string, link: string) => {
                mail.push({ email, link });
            });
            const agent = request.agent(app);
            const originalPassword = "old password 123";
            const password = "new password 456";
            const registration = await agent.post("/api/auth/register").send({
                username: "reset_user",
                email: "reset@example.com",
                fullName: "Reset User",
                password: originalPassword,
            });
            assert.equal(registration.status, 201);
            const id: string = registration.body.data.user.id;
            const oldToken: string = registration.body.data.token;
            // Документы до миграции не имеют поля credentialVersion: считаем их версией 0.
            await userModel.updateOne({ _id: id }, { $unset: { credentialVersion: 1 } });
            await sessionModel.updateMany({ user: id }, { $unset: { credentialVersion: 1 } });
            assert.equal(
                (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${oldToken}`))
                    .status,
                200,
            );
            const otherAgent = request.agent(app);
            const secondLogin = await otherAgent
                .post("/api/auth/login")
                .send({ identifier: "reset_user", password: originalPassword });
            assert.equal(secondLogin.status, 200);
            const secondToken: string = secondLogin.body.data.token;
            const unknown = await request(app)
                .post("/api/auth/forgot-password")
                .send({ identifier: "unknown" });
            const known = await request(app)
                .post("/api/auth/forgot-password")
                .send({ identifier: " RESET_USER " });
            assert.equal(known.status, 202);
            assert.equal(unknown.status, 202);
            assert.deepEqual(known.body, unknown.body);
            assert.equal(mail.length, 1);
            const sent = mail[0]!;
            assert.equal(sent.email, "reset@example.com");
            const token = new URLSearchParams(new URL(sent.link).hash.slice(1)).get("token")!;
            assert.match(token, /^[a-f0-9]{64}$/);
            const saved = await userModel
                .findById(id)
                .select("+passwordResetHash +passwordResetExpiresAt")
                .orFail();
            assert.equal(saved.passwordResetHash, createHash("sha256").update(token).digest("hex"));
            assert.ok(saved.passwordResetExpiresAt!.getTime() > Date.now());
            assert.ok(!JSON.stringify(known.body).includes(token));
            assert.equal(
                (
                    await request(app)
                        .post("/api/auth/forgot-password")
                        .send({ identifier: "reset@example.com" })
                ).status,
                202,
            );
            assert.equal(mail.length, 1);
            // Просроченный токен недействителен независимо от фоновой очистки.
            await userModel.updateOne(
                { _id: id },
                { passwordResetExpiresAt: new Date(Date.now() - 1000) },
            );
            assert.equal(
                (await request(app).post("/api/auth/reset-password").send({ token, password })).body
                    .error.code,
                "INVALID_RESET_TOKEN",
            );
            await userModel.updateOne(
                { _id: id },
                { passwordResetRequestedAt: new Date(Date.now() - 61_000) },
            );
            await request(app)
                .post("/api/auth/forgot-password")
                .send({ identifier: "reset@example.com" });
            assert.equal(mail.length, 2);
            const fresh = new URLSearchParams(new URL(mail[1]!.link).hash.slice(1)).get("token")!;
            assert.notEqual(fresh, token);
            assert.equal(
                (await request(app).post("/api/auth/reset-password").send({ token, password }))
                    .status,
                400,
            );
            const results = await Promise.all([
                request(app).post("/api/auth/reset-password").send({ token: fresh, password }),
                request(app).post("/api/auth/reset-password").send({ token: fresh, password }),
            ]);
            assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
            const changed = await userModel
                .findById(id)
                .select("+passwordResetHash +credentialVersion")
                .orFail();
            assert.equal(changed.passwordResetHash, undefined);
            assert.equal(changed.credentialVersion, 1);
            assert.equal(await sessionModel.countDocuments({ user: id }), 0);
            for (const bearer of [oldToken, secondToken]) {
                assert.equal(
                    (
                        await request(app)
                            .get("/api/auth/me")
                            .set("Authorization", `Bearer ${bearer}`)
                    ).status,
                    401,
                );
            }
            assert.equal(
                (
                    await agent
                        .post("/api/auth/refresh")
                        .set("X-Session-Request", "1")
                        .send({ active: false })
                ).status,
                401,
            );
            assert.equal(
                (
                    await request(app)
                        .post("/api/auth/login")
                        .send({ identifier: "reset_user", password: originalPassword })
                ).status,
                401,
            );
            // Даже запоздалый логин, проверивший старый пароль до сброса, не оживит сессию.
            const delayed = await createSession(id, 0);
            assert.equal(
                (
                    await request(app)
                        .get("/api/auth/me")
                        .set("Authorization", `Bearer ${delayed.token}`)
                ).status,
                401,
            );
            const login = await request(app)
                .post("/api/auth/login")
                .send({ identifier: "reset_user", password });
            assert.equal(login.status, 200);
            assert.equal(
                (
                    await request(app)
                        .get("/api/auth/me")
                        .set("Authorization", `Bearer ${login.body.data.token}`)
                ).status,
                200,
            );
            assert.equal(
                (
                    await request(app)
                        .post("/api/auth/reset-password")
                        .send({ token: fresh, password })
                ).status,
                400,
            );
        } finally {
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
