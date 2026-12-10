import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { io as connectClient, type Socket as ClientSocket } from "socket.io-client";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { readAccessClaims, signAccessToken } from "../src/config/jwt.js";
import { sessionModel } from "../src/models/sessionModel.js";
import { userModel } from "../src/models/userModel.js";
import { createSession, IDLE_MS } from "../src/services/sessionService.js";
import { registerSocketHandlers } from "../src/sockets/registerSocketHandlers.js";

// Только случайная локальная тестовая БД и фиктивный ключ, независимо от .env.
const database = `ichgram_session_audit_${randomUUID().replaceAll("-", "")}`;
const uri = `mongodb://127.0.0.1:27017/${database}`;
const secret = "local-audit-test-secret-not-for-production";
process.env.MONGO_URL = uri;
process.env.JWT_SECRET = secret;
const userId = "507f1f77bcf86cd799439011";
const sessionId = "507f1f77bcf86cd799439012";
const header = { "X-Session-Request": "1", Origin: "http://localhost:5173" };
const cookie = (refresh: string) => `ichgram_refresh=${refresh}`;

for (const [name, makeToken] of [
    ["missing sid", () => jwt.sign({ sub: userId }, secret, { expiresIn: "15m" })],
    [
        "malformed sid",
        () => jwt.sign({ sub: userId, sid: "invalid" }, secret, { expiresIn: "15m" }),
    ],
    ["missing expiry", () => jwt.sign({ sub: userId, sid: sessionId }, secret)],
    [
        "wrong signing algorithm",
        () =>
            jwt.sign({ sub: userId, sid: sessionId }, secret, {
                algorithm: "HS384",
                expiresIn: "15m",
            }),
    ],
    [
        "future not-before",
        () =>
            jwt.sign({ sub: userId, sid: sessionId }, secret, { notBefore: "1h", expiresIn: "2h" }),
    ],
    [
        "wrong secret with valid claims",
        () =>
            jwt.sign({ sub: userId, sid: sessionId }, "different-local-test-secret", {
                expiresIn: "15m",
            }),
    ],
    [
        "expired token with valid claims",
        () => jwt.sign({ sub: userId, sid: sessionId }, secret, { expiresIn: -1 }),
    ],
] as const) {
    test(`JWT rejects ${name}`, () => assert.equal(readAccessClaims(makeToken()), null));
}

test("JWT accepts a correctly signed user/session pair and bounded expiry", () => {
    const token = signAccessToken(userId, sessionId);
    const claims = readAccessClaims(token);
    assert.ok(claims);
    assert.equal(claims.userId, userId);
    assert.equal(claims.sessionId, sessionId);
    assert.ok(claims.expiresAt > Date.now() + 14 * 60000);
    assert.ok(claims.expiresAt <= Date.now() + 15 * 60000);
});

test("logout requires CSRF header even when no session exists", async () => {
    const response = await request(createApp()).post("/api/auth/logout");
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, "CSRF_REJECTED");
});

test("untrusted origin cannot invoke logout even with CSRF header", async () => {
    const response = await request(createApp())
        .post("/api/auth/logout")
        .set({ ...header, Origin: "https://untrusted.invalid" });
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, "FORBIDDEN_ORIGIN");
});

for (const [name, value] of [
    ["malformed", "ichgram_refresh=invalid"],
    ["duplicate", `${cookie("a".repeat(64))}; ${cookie("b".repeat(64))}`],
    ["wrong-name", `other=${"a".repeat(64)}`],
] as const) {
    test(`refresh rejects ${name} cookie without clearing a possibly newer cookie`, async () => {
        const response = await request(createApp())
            .post("/api/auth/refresh")
            .set(header)
            .set("Cookie", value);
        assert.equal(response.status, 401);
        assert.equal(response.body.error.code, "SESSION_EXPIRED");
        assert.equal(response.headers["set-cookie"], undefined);
        assert.equal(response.headers["cache-control"], "no-store");
    });
}

describe("isolated MongoDB session security", { timeout: 30000 }, () => {
    let alice: string;
    let bob: string;
    const password = "Audit test password 123!";
    before(async () => {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
        const passwordHash = await bcrypt.hash(password, 4);
        const a = await userModel.create({
            username: "audit_alice",
            email: "alice@audit.invalid",
            fullName: "Alice",
            passwordHash,
        });
        const b = await userModel.create({
            username: "audit_bob",
            email: "bob@audit.invalid",
            fullName: "Bob",
            passwordHash,
        });
        alice = a.id;
        bob = b.id;
    });
    after(async () => {
        try {
            if (mongoose.connection.readyState === 1 && mongoose.connection.name === database)
                await mongoose.connection.dropDatabase();
        } finally {
            await mongoose.disconnect();
        }
    });
    const getMe = (token: string) =>
        request(createApp()).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    const refresh = (value: string, data = {}, token?: string) => {
        const call = request(createApp())
            .post("/api/auth/refresh")
            .set(header)
            .set("Cookie", cookie(value))
            .send(data);
        return token ? call.set("Authorization", `Bearer ${token}`) : call;
    };
    const sidOf = (token: string) => readAccessClaims(token)!.sessionId;

    test("a correctly signed JWT cannot use another user's session id", async () => {
        const session = await createSession(alice);
        const wrong = signAccessToken(bob, sidOf(session.token));
        const response = await getMe(wrong);
        assert.equal(response.status, 401);
        assert.equal(response.body.error.code, "INVALID_TOKEN");
    });
    test("a stale tab cannot extend a different account's cookie session", async () => {
        const a = await createSession(alice);
        const b = await createSession(bob);
        const sid = sidOf(b.token);
        const earlier = new Date(Date.now() - IDLE_MS + 120000);
        await sessionModel.updateOne({ _id: sid }, { lastActivityAt: earlier });
        const response = await refresh(
            b.refresh,
            { active: true, sessionId: sidOf(a.token) },
            a.token,
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.data.user.id, bob);
        assert.equal(response.body.data.sessionId, sid);
        assert.equal(
            (await sessionModel.findById(sid).orFail()).lastActivityAt.getTime(),
            earlier.getTime(),
        );
    });
    test("refresh uses the cookie identity, not a supplied unrelated JWT", async () => {
        const a = await createSession(alice);
        const b = await createSession(bob);
        const response = await refresh(b.refresh, { active: false }, a.token);
        assert.equal(response.status, 200);
        assert.equal(readAccessClaims(response.body.data.token)?.userId, bob);
        assert.equal(readAccessClaims(response.body.data.token)?.sessionId, sidOf(b.token));
        assert.equal(response.headers["set-cookie"], undefined);
        assert.equal(response.headers["cache-control"], "no-store");
    });
    test("credential version mismatch revokes JWT and refresh even before session cleanup", async () => {
        const user = await userModel.create({
            username: "audit_version",
            email: "version@audit.invalid",
            fullName: "Version",
            passwordHash: "test-only-hash",
        });
        const s = await createSession(user.id);
        await userModel.updateOne({ _id: user._id }, { $inc: { credentialVersion: 1 } });
        assert.equal((await getMe(s.token)).status, 401);
        assert.equal((await refresh(s.refresh)).status, 401);
        assert.equal(await sessionModel.findById(sidOf(s.token)), null);
    });
    test("a new login revokes the previous browser session but not another browser", async () => {
        const previous = await createSession(alice);
        const other = await createSession(alice);
        const response = await request(createApp())
            .post("/api/auth/login")
            .set(header)
            .set("Cookie", cookie(previous.refresh))
            .send({ identifier: "audit_bob", password });
        assert.equal(response.status, 200);
        assert.equal(response.body.data.user.id, bob);
        assert.equal((await getMe(previous.token)).status, 401);
        assert.equal((await refresh(previous.refresh)).status, 401);
        assert.equal((await getMe(other.token)).status, 200);
    });
    test("logout with an expired JWT revokes its cookie session, leaving other sessions intact", async () => {
        const current = await createSession(alice);
        const other = await createSession(alice);
        const expired = jwt.sign({ sub: alice, sid: sidOf(current.token) }, secret, {
            expiresIn: -1,
        });
        const response = await request(createApp())
            .post("/api/auth/logout")
            .set(header)
            .set("Cookie", cookie(current.refresh))
            .set("Authorization", `Bearer ${expired}`);
        assert.equal(response.status, 200);
        const cookies = response.headers["set-cookie"] as unknown as string[];
        assert.match(cookies[0]!, /ichgram_refresh=;/);
        assert.match(cookies[0]!, /Path=\/api\/auth/i);
        assert.equal((await getMe(current.token)).status, 401);
        assert.equal((await getMe(other.token)).status, 200);
    });
    test("refresh hash stored in MongoDB cannot itself authenticate as the cookie", async () => {
        const s = await createSession(alice);
        const stored = await sessionModel.findById(sidOf(s.token)).orFail();
        assert.equal(stored.refreshHash, createHash("sha256").update(s.refresh).digest("hex"));
        assert.equal((await refresh(stored.refreshHash)).status, 401);
        assert.equal((await refresh(s.refresh)).status, 200);
    });
    test("concurrent background refreshes do not change last activity", async () => {
        const s = await createSession(alice);
        const sid = sidOf(s.token);
        const before = (await sessionModel.findById(sid).orFail()).lastActivityAt.getTime();
        const responses = await Promise.all(
            Array.from({ length: 5 }, () => refresh(s.refresh, { active: false }, s.token)),
        );
        for (const response of responses) {
            assert.equal(response.status, 200);
            assert.equal(response.body.data.token, s.token);
        }
        assert.equal((await sessionModel.findById(sid).orFail()).lastActivityAt.getTime(), before);
    });
    test("logout disconnects only sockets belonging to the revoked session", async () => {
        const revoked = await createSession(alice);
        const other = await createSession(alice);
        const app = createApp();
        const http = createServer(app);
        const io = new Server(http);
        app.set("socketIo", io);
        registerSocketHandlers(io);
        const clients: ClientSocket[] = [];
        try {
            await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
            const address = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
            const connect = async (token: string) => {
                const client = connectClient(address, {
                    auth: { token },
                    transports: ["websocket"],
                    reconnection: false,
                    timeout: 3000,
                    autoConnect: false,
                });
                clients.push(client);
                await new Promise<void>((resolve, reject) => {
                    client.once("connect", resolve);
                    client.once("connect_error", reject);
                    client.connect();
                });
                return client;
            };
            const first = await connect(revoked.token);
            const second = await connect(other.token);
            // Слушатель ставится до logout, иначе событие может быть пропущено.
            let disconnected = false;
            first.once("disconnect", () => {
                disconnected = true;
            });
            const response = await request(http)
                .post("/api/auth/logout")
                .set(header)
                .set("Cookie", cookie(revoked.refresh));
            assert.equal(response.status, 200);
            // Событие Socket.IO и ответ HTTP могут приходить в разном порядке.
            const deadline = Date.now() + 3000;
            while (!disconnected && Date.now() < deadline)
                await new Promise((resolve) => setTimeout(resolve, 20));
            assert.equal(disconnected, true);
            assert.equal(first.connected, false);
            assert.equal(second.connected, true);
            assert.equal((await getMe(other.token)).status, 200);
        } finally {
            clients.forEach((client) => client.disconnect());
            await new Promise<void>((resolve) => io.close(() => resolve()));
        }
    });
});
