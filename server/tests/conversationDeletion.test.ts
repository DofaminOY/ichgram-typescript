import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { userModel } from "../src/models/userModel.js";
import { messageModel } from "../src/models/messageModel.js";
import { deletedMessageReceiptModel } from "../src/models/deletedMessageReceiptModel.js";
import { scheduleDeletedMessagePurge } from "../src/services/conversationDeletionService.js";

test(
    "deletion preserves the other copy, hides all pages and unread counts, and never restores old history",
    { timeout: 30000 },
    async () => {
        const database = `ichgram_delete_${randomUUID().replaceAll("-", "")}`;
        process.env.MONGO_URL = `mongodb://127.0.0.1:27017/${database}`;
        process.env.JWT_SECRET = "conversation-deletion-test-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
        try {
            await Promise.all([
                userModel.init(),
                messageModel.init(),
                deletedMessageReceiptModel.init(),
            ]);
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const create = (name: string) =>
                userModel.create({
                    username: name,
                    email: `${name}@example.test`,
                    fullName: name,
                    passwordHash,
                });
            const [alice, bob, charlie] = await Promise.all([
                create("delete_alice"),
                create("delete_bob"),
                create("delete_charlie"),
            ]);
            const a = alice._id.toString(),
                b = bob._id.toString(),
                c = charlie._id.toString();
            const [aToken, bToken, cToken] = await Promise.all([
                testAccessToken(a),
                testAccessToken(b),
                testAccessToken(c),
            ]);
            const app = createApp();
            const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
            const send = (token: string, peer: string, id: string) =>
                request(app)
                    .post(`/api/messages/${peer}`)
                    .set(auth(token))
                    .send({ text: id, clientMessageId: id });
            const del = (token: string, peer: string, scope: string) =>
                request(app).delete(`/api/messages/${peer}`).set(auth(token)).send({ scope });
            const history = (token: string, peer: string, suffix = "") =>
                request(app).get(`/api/messages/${peer}${suffix}`).set(auth(token));
            const unread = async (token: string) =>
                (await request(app).get("/api/messages/unread-count").set(auth(token))).body.data
                    .count;
            const dialogs = async (token: string) =>
                (await request(app).get("/api/messages/conversations").set(auth(token))).body.data
                    .conversations;
            assert.equal(
                (await request(app).delete(`/api/messages/${b}`).send({ scope: "me" })).status,
                401,
            );
            assert.equal((await del(aToken, a.toUpperCase(), "everyone")).status, 400);
            assert.equal((await del(aToken, b, "invalid")).status, 400);
            assert.equal(
                (
                    await request(app)
                        .delete(`/api/messages/${b}`)
                        .set(auth(aToken))
                        .send({ scope: "everyone", ownerId: c })
                ).status,
                400,
            );
            const old = await send(bToken, a, "old-message-one");
            assert.equal(old.status, 201);
            assert.equal((await send(aToken, b, "old-message-two")).status, 201);
            assert.equal((await send(cToken, a, "unrelated-message")).status, 201);
            assert.equal(await unread(aToken), 2);
            // Посторонний может удалить только свой пустой диалог с Bob.
            assert.equal((await del(cToken, b, "everyone")).status, 200);
            assert.equal((await history(aToken, b)).body.data.messages.length, 2);
            assert.equal((await del(aToken, b, "me")).status, 200);
            assert.equal((await history(aToken, b)).body.data.messages.length, 0);
            assert.equal(
                (await history(aToken, b, "?page=2&limit=1")).body.data.messages.length,
                0,
            );
            assert.equal((await history(bToken, a)).body.data.messages.length, 2);
            assert.equal((await dialogs(aToken)).length, 1);
            assert.equal(await unread(aToken), 1);
            assert.equal(await messageModel.countDocuments({}), 3);
            assert.equal(
                (
                    await request(app)
                        .put(`/api/messages/${b}/read`)
                        .set(auth(aToken))
                        .send({ throughMessageId: old.body.data.message.id })
                ).status,
                404,
            );
            assert.equal((await send(aToken, b, "old-message-two")).status, 409);
            assert.equal((await send(bToken, a, "new-message-three")).status, 201);
            assert.deepEqual(
                (await history(aToken, b)).body.data.messages.map(
                    (message: { text: string }) => message.text,
                ),
                ["new-message-three"],
            );
            assert.equal((await history(bToken, a)).body.data.messages.length, 3);
            assert.equal(await unread(aToken), 2);
            // Bob удаляет свою копию. Старые общие сообщения исчезают физически, новое остаётся у Alice.
            assert.equal((await del(bToken, a, "me")).status, 200);
            assert.equal((await history(bToken, a)).body.data.messages.length, 0);
            assert.equal((await history(aToken, b)).body.data.messages.length, 1);
            assert.equal(await messageModel.countDocuments({}), 2);
            assert.equal(await deletedMessageReceiptModel.countDocuments({}), 2);
            assert.equal((await send(bToken, a, "old-message-one")).status, 409);
            // Удаление для всех очищает даже невидимую локальную копию и не трогает третий диалог.
            assert.equal((await del(aToken, b, "everyone")).status, 200);
            assert.equal((await history(aToken, b)).body.data.messages.length, 0);
            assert.equal((await history(bToken, a)).body.data.messages.length, 0);
            assert.equal(await messageModel.countDocuments({}), 1);
            assert.equal(await unread(aToken), 1);
            assert.equal((await send(bToken, a, "new-message-three")).status, 409);
            assert.equal((await send(bToken, a, "after-delete-all")).status, 201);
            assert.equal((await history(aToken, b)).body.data.messages.length, 1);
            assert.equal((await history(bToken, a)).body.data.messages.length, 1);
            // Одновременное удаление обеими сторонами и повторный запрос безопасны.
            const responses = await Promise.all([del(aToken, b, "me"), del(bToken, a, "me")]);
            assert.ok(responses.every((response) => response.status === 200));
            assert.equal((await del(aToken, b, "me")).status, 200);
            assert.equal(await messageModel.countDocuments({}), 1);
            // Имитация остановки процесса после скрытия, но до физической очистки.
            const interrupted = await send(aToken, b, "interrupted-delete");
            assert.equal(interrupted.status, 201);
            await messageModel.updateOne(
                { _id: interrupted.body.data.message.id },
                { $set: { deletedFor: [alice._id, bob._id] } },
            );
            await scheduleDeletedMessagePurge();
            assert.equal(await messageModel.countDocuments({}), 1);
            assert.equal((await send(aToken, b, "interrupted-delete")).status, 409);
        } finally {
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
