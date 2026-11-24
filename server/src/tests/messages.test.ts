import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { io as connectClient, type Socket as ClientSocket } from "socket.io-client";
import { Server } from "socket.io";
import { createApp } from "../app.js";
import { testAccessToken } from "./sessionTestHelper.js";
import { userModel } from "../models/userModel.js";
import { messageModel } from "../models/messageModel.js";
import { registerSocketHandlers } from "../sockets/registerSocketHandlers.js";

/** Неавторизованные пользователи не могут читать или отправлять сообщения. */
test("private message REST endpoints require JWT", async () => {
    const app = createApp();
    assert.equal((await request(app).get("/api/messages/conversations")).status, 401);
    assert.equal((await request(app).get("/api/messages/507f1f77bcf86cd799439011")).status, 401);
    assert.equal(
        (
            await request(app)
                .post("/api/messages/507f1f77bcf86cd799439011")
                .send({ text: "hi", clientMessageId: "client-00001" })
        ).status,
        401,
    );
});

/** Проверяет приватность истории, повторную отправку и безопасные поля DTO. */
test(
    "private messages persist, paginate, deduplicate and isolate conversations",
    { timeout: 25000 },
    async () => {
        const database = `ichgram_messages_${randomUUID().replaceAll("-", "")}`;
        process.env.MONGO_URL = `mongodb://127.0.0.1:27017/${database}`;
        process.env.JWT_SECRET = "messages-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
        try {
            await Promise.all([userModel.init(), messageModel.init()]);
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const alice = await userModel.create({
                username: "msg_alice",
                email: "alice@example.com",
                fullName: "Alice",
                passwordHash,
            });
            const bob = await userModel.create({
                username: "msg_bob",
                email: "bob@example.com",
                fullName: "Bob",
                passwordHash,
            });
            const charlie = await userModel.create({
                username: "msg_charlie",
                email: "charlie@example.com",
                fullName: "Charlie",
                passwordHash,
            });
            const app = createApp();
            const auth = async (id: string) => ({
                Authorization: `Bearer ${await testAccessToken(id)}`,
            });
            const aId = alice._id.toString(),
                bId = bob._id.toString(),
                cId = charlie._id.toString();
            const url = `/api/messages/${bId}`;
            const payload = { text: "Hello Bob", clientMessageId: "msg-unique-1234" };

            const first = await request(app)
                .post(url)
                .set(await auth(aId))
                .send(payload);
            assert.equal(first.status, 201);
            assert.equal(first.body.data.message.senderId, aId);
            assert.equal(first.body.data.message.recipientId, bId);
            assert.equal(first.body.data.message.clientMessageId, payload.clientMessageId);
            const duplicate = await request(app)
                .post(url)
                .set(await auth(aId))
                .send(payload);
            assert.equal(duplicate.status, 200);
            assert.equal(duplicate.body.data.message.id, first.body.data.message.id);
            assert.equal(await messageModel.countDocuments({}), 1);
            const conflict = await request(app)
                .post(url)
                .set(await auth(aId))
                .send({ text: "Different text", clientMessageId: payload.clientMessageId });
            assert.equal(conflict.status, 409);
            const spoof = await request(app)
                .post(url)
                .set(await auth(aId))
                .send({ text: "Spoof", clientMessageId: "client-12345678", senderId: cId });
            assert.equal(spoof.status, 400);
            const redirected = await request(app)
                .post(url)
                .set(await auth(aId))
                .send({ text: "Redirected", clientMessageId: "client-12345678", recipientId: cId });
            assert.equal(redirected.status, 400);
            const invalid = await request(app)
                .post(url)
                .set(await auth(aId))
                .send({ text: " ", clientMessageId: "client-12345678" });
            assert.equal(invalid.status, 400);
            const self = await request(app)
                .post(`/api/messages/${aId}`)
                .set(await auth(aId))
                .send({ text: "Self", clientMessageId: "client-12345678" });
            assert.equal(self.status, 400);
            assert.equal(
                (
                    await request(app)
                        .post(`/api/messages/${cId}`)
                        .set(await auth(aId))
                        .send({ text: "c", clientMessageId: "client-12345678" })
                ).status,
                201,
            );
            assert.equal(
                (
                    await request(app)
                        .post(`/api/messages/${aId}`)
                        .set(await auth(bId))
                        .send({ text: "Hi Alice", clientMessageId: "client-12345679" })
                ).status,
                201,
            );

            const history = await request(app)
                .get(`/api/messages/${aId}`)
                .set(await auth(bId));
            assert.equal(history.status, 200);
            assert.equal(history.body.data.messages.length, 2);
            assert.equal(history.body.data.user.id, aId);
            assert.equal(history.body.data.user.email, undefined);
            assert.equal(history.body.data.messages[0].text, "Hello Bob");
            const privateHistory = await request(app)
                .get(`/api/messages/${bId}`)
                .set(await auth(cId));
            assert.equal(privateHistory.status, 200);
            assert.equal(privateHistory.body.data.messages.length, 0);
            const paged = await request(app)
                .get(`/api/messages/${aId}?page=1&limit=1`)
                .set(await auth(bId));
            assert.equal(paged.status, 200);
            assert.equal(paged.body.data.messages.length, 1);
            assert.equal(paged.body.meta.hasMore, true);
            assert.equal(
                (
                    await request(app)
                        .get(`/api/messages/${aId}?limit=51`)
                        .set(await auth(bId))
                ).status,
                400,
            );

            const dialogs = await request(app)
                .get("/api/messages/conversations")
                .set(await auth(aId));
            assert.equal(dialogs.status, 200);
            assert.equal(dialogs.body.data.conversations.length, 2);
            assert.deepEqual(
                dialogs.body.data.conversations
                    .map((x: { user: { id: string } }) => x.user.id)
                    .sort(),
                [bId, cId].sort(),
            );
            assert.equal(dialogs.body.data.conversations[0].user.passwordHash, undefined);
            assert.equal(dialogs.body.data.conversations[0].user.email, undefined);
        } finally {
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);

/** Сокет отвергает неверный JWT и доставляет сообщение только участникам. */
test(
    "Socket.io rejects invalid JWT and delivers messages with acknowledgment",
    { timeout: 25000 },
    async () => {
        const database = `ichgram_socket_${randomUUID().replaceAll("-", "")}`;
        process.env.MONGO_URL = `mongodb://127.0.0.1:27017/${database}`;
        process.env.JWT_SECRET = "socket-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
        const httpServer = createServer(createApp());
        const io = new Server(httpServer);
        registerSocketHandlers(io);
        const clients: ClientSocket[] = [];
        try {
            await Promise.all([userModel.init(), messageModel.init()]);
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const alice = await userModel.create({
                username: "socket_alice",
                email: "a@socket.test",
                fullName: "Alice",
                passwordHash,
            });
            const bob = await userModel.create({
                username: "socket_bob",
                email: "b@socket.test",
                fullName: "Bob",
                passwordHash,
            });
            const charlie = await userModel.create({
                username: "socket_charlie",
                email: "c@socket.test",
                fullName: "Charlie",
                passwordHash,
            });
            await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
            const uri = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
            const unauthorized = connectClient(uri, {
                auth: { token: "invalid" },
                transports: ["websocket"],
                reconnection: false,
            });
            clients.push(unauthorized);
            const rejected = await new Promise<Error>((resolve) =>
                unauthorized.once("connect_error", resolve),
            );
            assert.equal(rejected.message, "UNAUTHORIZED");
            const openClient = async (id: string) => {
                const socket = connectClient(uri, {
                    auth: { token: await testAccessToken(id) },
                    transports: ["websocket"],
                    reconnection: false,
                });
                clients.push(socket);
                return socket;
            };
            const a = await openClient(alice._id.toString());
            const b = await openClient(bob._id.toString());
            const c = await openClient(charlie._id.toString());
            await Promise.all(
                [a, b, c].map(
                    (socket) =>
                        new Promise<void>((resolve, reject) => {
                            if (socket.connected) {
                                resolve();
                                return;
                            }
                            socket.once("connect", () => resolve());
                            socket.once("connect_error", reject);
                        }),
                ),
            );
            let charlieReceived = 0;
            c.on("receiveMessage", () => {
                charlieReceived++;
            });
            const gotOnBob = new Promise<{ text: string; senderId: string }>((resolve) =>
                b.once("receiveMessage", resolve),
            );
            const payload = {
                recipientId: bob._id.toString(),
                text: "Socket hello",
                clientMessageId: "socket-unique-1234",
            };
            const ack = await new Promise<{ ok: boolean; message: { senderId: string } }>(
                (resolve, reject) => {
                    a.timeout(3000).emit(
                        "sendMessage",
                        payload,
                        (error: Error | null, response: unknown) => {
                            if (error) reject(error);
                            else
                                resolve(response as { ok: boolean; message: { senderId: string } });
                        },
                    );
                },
            );
            assert.equal(ack.ok, true);
            assert.equal(ack.message.senderId, alice._id.toString());
            const incoming = await gotOnBob;
            assert.equal(incoming.text, "Socket hello");
            assert.equal(incoming.senderId, alice._id.toString());
            assert.equal(charlieReceived, 0);
            assert.equal(await messageModel.countDocuments({}), 1);
        } finally {
            clients.forEach((client) => client.disconnect());
            await new Promise<void>((resolve) => io.close(() => resolve()));
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
