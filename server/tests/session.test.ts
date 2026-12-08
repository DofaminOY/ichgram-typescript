import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { sessionModel } from "../src/models/sessionModel.js";
import { IDLE_MS, ABSOLUTE_MS } from "../src/services/sessionService.js";

const sessionHeader = { "X-Session-Request": "1", Origin: "http://localhost:5173" };

/** Проверяет защиту cookie-маршрутов без обращения к MongoDB. */
test("refresh rejects missing CSRF header and untrusted origin", async () => {
    const app = createApp();
    assert.equal((await request(app).post("/api/auth/refresh")).status, 403);
    assert.equal(
        (
            await request(app)
                .post("/api/auth/refresh")
                .set({ ...sessionHeader, Origin: "https://evil.example" })
        ).status,
        403,
    );
    assert.equal((await request(app).post("/api/auth/refresh").set(sessionHeader)).status, 401);
});

/** Проверяет восстановление входа, тайм-ауты, отзыв и отсутствие токена в ответе cookie. */
test(
    "browser session restores, expires on inactivity or absolute deadline and revokes JWT on logout",
    { timeout: 30000 },
    async () => {
        const database = `ichgram_session_${randomUUID().replaceAll("-", "")}`;
        process.env.MONGO_URL = `mongodb://127.0.0.1:27017/${database}`;
        process.env.JWT_SECRET = "local-session-test-secret-not-for-production";
        await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
        try {
            const app = createApp();
            const agent = request.agent(app);
            const credentials = { identifier: "session_user", password: "Correct password 123!" };
            const registration = await agent.post("/api/auth/register").send({
                email: "session@example.com",
                username: credentials.identifier,
                fullName: "Session User",
                password: credentials.password,
            });
            assert.equal(registration.status, 201);
            const cookies = registration.headers["set-cookie"] as unknown as string[];
            assert.ok(cookies[0]?.includes("HttpOnly"));
            assert.ok(cookies[0]?.includes("SameSite=Lax"));
            assert.ok(cookies[0]?.includes("Path=/api/auth"));
            const initialToken: string = registration.body.data.token;
            const claims = jwt.decode(initialToken) as jwt.JwtPayload;
            assert.equal(claims.exp! - claims.iat!, 15 * 60);
            const sid: string = claims.sid;
            const original = await sessionModel.findById(sid).orFail();
            assert.equal(
                original.expiresAt.getTime() - original.lastActivityAt.getTime(),
                ABSOLUTE_MS,
            );
            assert.match(original.refreshHash, /^[a-f0-9]{64}$/);
            assert.ok(!cookies[0]!.includes(original.refreshHash));
            // F5: access JWT отсутствует, но cookie остаётся в браузере.
            const restored = await agent
                .post("/api/auth/refresh")
                .set(sessionHeader)
                .send({ active: false });
            assert.equal(restored.status, 200);
            assert.equal(restored.body.data.sessionId, sid);
            assert.equal(restored.body.data.user.id, registration.body.data.user.id);
            assert.equal(
                (await sessionModel.findById(sid).orFail()).lastActivityAt.getTime(),
                original.lastActivityAt.getTime(),
            );
            // Действительный JWT не обновляется без необходимости.
            const stable = await agent
                .post("/api/auth/refresh")
                .set(sessionHeader)
                .set("Authorization", `Bearer ${restored.body.data.token}`)
                .send({ active: false });
            assert.equal(stable.body.data.token, restored.body.data.token);
            // Проверка фоновых запросов и явной активности.
            const earlier = new Date(Date.now() - IDLE_MS + 120000);
            await sessionModel.updateOne({ _id: sid }, { lastActivityAt: earlier });
            assert.equal(
                (await agent.get("/api/auth/me").set("Authorization", `Bearer ${initialToken}`))
                    .status,
                200,
            );
            assert.equal(
                (await sessionModel.findById(sid).orFail()).lastActivityAt.getTime(),
                earlier.getTime(),
            );
            const active = await agent
                .post("/api/auth/refresh")
                .set(sessionHeader)
                .send({ active: true, sessionId: sid });
            assert.equal(active.status, 200);
            assert.ok(
                (await sessionModel.findById(sid).orFail()).lastActivityAt.getTime() >
                    earlier.getTime(),
            );
            await sessionModel.updateOne(
                { _id: sid },
                { lastActivityAt: new Date(Date.now() - IDLE_MS - 1000) },
            );
            assert.equal(
                (
                    await agent
                        .post("/api/auth/refresh")
                        .set(sessionHeader)
                        .send({ active: true, sessionId: sid })
                ).status,
                401,
            );
            assert.equal(
                (await agent.get("/api/auth/me").set("Authorization", `Bearer ${initialToken}`))
                    .status,
                401,
            );
            // Новый вход после истечения сессии и абсолютный срок независимо от активности.
            const login = await agent.post("/api/auth/login").send(credentials);
            assert.equal(login.status, 200);
            const second = jwt.decode(login.body.data.token) as jwt.JwtPayload;
            await sessionModel.updateOne(
                { _id: second.sid },
                { expiresAt: new Date(Date.now() - 1000) },
            );
            assert.equal(
                (
                    await agent
                        .post("/api/auth/refresh")
                        .set(sessionHeader)
                        .send({ active: true, sessionId: second.sid })
                ).status,
                401,
            );
            const last = await agent.post("/api/auth/login").send(credentials);
            assert.equal(last.status, 200);
            const lastToken: string = last.body.data.token;
            assert.equal((await agent.post("/api/auth/logout").set(sessionHeader)).status, 200);
            assert.equal(
                (await agent.get("/api/auth/me").set("Authorization", `Bearer ${lastToken}`))
                    .status,
                401,
            );
            assert.equal((await agent.post("/api/auth/refresh").set(sessionHeader)).status, 401);
            // Старые JWT без sid больше не принимаются.
            const legacy = jwt.sign(
                { sub: registration.body.data.user.id },
                process.env.JWT_SECRET,
                { expiresIn: "1h" },
            );
            assert.equal(
                (await agent.get("/api/auth/me").set("Authorization", `Bearer ${legacy}`)).status,
                401,
            );
        } finally {
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
