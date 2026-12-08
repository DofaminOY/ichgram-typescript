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
import { followModel } from "../src/models/followModel.js";
import { notificationModel } from "../src/models/notificationModel.js";
import { reconcileReactionNotifications } from "../src/services/reactionNotificationService.js";

test(
    "reaction notifications reflect active likes and follows and repair legacy duplicates",
    { timeout: 30000 },
    async () => {
        const uri = `mongodb://127.0.0.1:27017/ichgram_reactions_${randomUUID().replaceAll("-", "")}`;
        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "reaction-notifications-test-secret";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
        try {
            await Promise.all([
                userModel.init(),
                postModel.init(),
                likeModel.init(),
                followModel.init(),
                notificationModel.init(),
            ]);
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const makeUser = (username: string) =>
                userModel.create({
                    username,
                    email: `${username}@example.com`,
                    fullName: username,
                    passwordHash,
                });
            const owner = await makeUser("reaction_owner");
            const actor = await makeUser("reaction_actor");
            const other = await makeUser("reaction_other");
            const post = await postModel.create({
                author: owner._id,
                image: "data:image/png;base64,AA==",
            });
            const second = await postModel.create({
                author: owner._id,
                image: "data:image/png;base64,AA==",
            });
            const app = createApp();
            const [ownerToken, actorToken, otherToken] = await Promise.all([
                testAccessToken(owner._id.toString()),
                testAccessToken(actor._id.toString()),
                testAccessToken(other._id.toString()),
            ]);
            const actorHeaders = { Authorization: `Bearer ${actorToken}` };
            const ownerHeaders = { Authorization: `Bearer ${ownerToken}` };
            const otherHeaders = { Authorization: `Bearer ${otherToken}` };
            const likeUrl = `/api/posts/${post._id}/like`;
            const secondUrl = `/api/posts/${second._id}/like`;
            const followUrl = `/api/users/${owner._id}/follow`;
            const likeFilter = {
                type: "like" as const,
                recipient: owner._id,
                actor: actor._id,
                post: post._id,
            };
            const followFilter = {
                type: "follow" as const,
                recipient: owner._id,
                actor: actor._id,
            };

            // Другой пользователь и другой пост не должны пострадать от очистки.
            assert.equal((await request(app).put(likeUrl).set(otherHeaders)).status, 200);
            assert.equal((await request(app).put(secondUrl).set(actorHeaders)).status, 200);
            const comment = await request(app)
                .post(`/api/posts/${post._id}/comments`)
                .set(actorHeaders)
                .send({ text: "A real comment" });
            assert.equal(comment.status, 201);
            const sameText = await request(app)
                .post(`/api/posts/${post._id}/comments`)
                .set(actorHeaders)
                .send({ text: "A real comment" });
            assert.equal(sameText.status, 201);
            assert.equal(
                await notificationModel.countDocuments({ type: "comment", recipient: owner._id }),
                2,
            );
            assert.equal(
                (
                    await request(app)
                        .delete(`/api/posts/${post._id}/comments/${sameText.body.data.comment.id}`)
                        .set(actorHeaders)
                ).status,
                200,
            );
            assert.equal(
                await notificationModel.countDocuments({ type: "comment", recipient: owner._id }),
                1,
            );

            for (let i = 0; i < 4; i++) {
                assert.equal((await request(app).put(likeUrl).set(actorHeaders)).status, 200);
                assert.equal((await request(app).put(likeUrl).set(actorHeaders)).status, 200);
                assert.equal(await notificationModel.countDocuments(likeFilter), 1);
                assert.equal((await request(app).delete(likeUrl).set(actorHeaders)).status, 200);
                assert.equal((await request(app).delete(likeUrl).set(actorHeaders)).status, 200);
                assert.equal(await notificationModel.countDocuments(likeFilter), 0);
                assert.equal((await request(app).put(followUrl).set(actorHeaders)).status, 200);
                assert.equal((await request(app).put(followUrl).set(actorHeaders)).status, 200);
                assert.equal(await notificationModel.countDocuments(followFilter), 1);
                assert.equal((await request(app).delete(followUrl).set(actorHeaders)).status, 200);
                assert.equal(await notificationModel.countDocuments(followFilter), 0);
            }
            // Параллельные одинаковые запросы и смешанные PUT/DELETE не размножают события.
            const adds = await Promise.all(
                Array.from({ length: 8 }, () => request(app).put(likeUrl).set(actorHeaders)),
            );
            assert.ok(adds.every((res) => res.status === 200));
            assert.equal(await notificationModel.countDocuments(likeFilter), 1);
            const mixed = await Promise.all(
                Array.from({ length: 10 }, (_, i) =>
                    (i % 2 ? request(app).put(likeUrl) : request(app).delete(likeUrl)).set(
                        actorHeaders,
                    ),
                ),
            );
            assert.ok(mixed.every((res) => res.status === 200));
            assert.equal(
                await notificationModel.countDocuments(likeFilter),
                await likeModel.countDocuments({ user: actor._id, post: post._id }),
            );
            assert.equal((await request(app).put(likeUrl).set(actorHeaders)).status, 200);
            const original = await notificationModel.findOne(likeFilter).orFail();
            assert.equal(
                (
                    await request(app)
                        .patch(`/api/notifications/${original._id}/read`)
                        .set(ownerHeaders)
                ).status,
                200,
            );
            assert.equal((await request(app).put(likeUrl).set(actorHeaders)).status, 200);
            const unchanged = await notificationModel.findOne(likeFilter).orFail();
            assert.equal(unchanged._id.toString(), original._id.toString());
            assert.ok(unchanged.readAt);
            assert.equal(unchanged.createdAt.getTime(), original.createdAt.getTime());

            // Имитируем базу старой версии: несколько активных и устаревших уведомлений.
            await notificationModel.deleteMany(likeFilter);
            const newestRead = new Date("2026-01-03T00:00:00Z");
            await notificationModel.create({
                ...likeFilter,
                createdAt: new Date("2026-01-01T00:00:00Z"),
            });
            await notificationModel.create({
                ...likeFilter,
                createdAt: new Date("2026-01-02T00:00:00Z"),
                readAt: newestRead,
            });
            await notificationModel.create({ ...followFilter }); // Подписка уже отменена.
            const postCount = await postModel.countDocuments();
            const likeCount = await likeModel.countDocuments();
            await reconcileReactionNotifications();
            await reconcileReactionNotifications();
            assert.equal(await notificationModel.countDocuments(likeFilter), 1);
            assert.equal(await notificationModel.countDocuments(followFilter), 0);
            const repaired = await notificationModel.findOne(likeFilter).orFail();
            assert.equal(
                repaired._id.toString(),
                (
                    await likeModel.findOne({ user: actor._id, post: post._id }).orFail()
                )._id.toString(),
            );
            assert.equal(repaired.readAt?.getTime(), newestRead.getTime());
            assert.equal(await postModel.countDocuments(), postCount);
            assert.equal(await likeModel.countDocuments(), likeCount);
            assert.equal(
                await notificationModel.countDocuments({ type: "comment", recipient: owner._id }),
                1,
            );
            assert.equal(
                await notificationModel.countDocuments({
                    type: "like",
                    actor: other._id,
                    post: post._id,
                }),
                1,
            );
            assert.equal(
                await notificationModel.countDocuments({
                    type: "like",
                    actor: actor._id,
                    post: second._id,
                }),
                1,
            );

            assert.equal((await request(app).delete(likeUrl).set(actorHeaders)).status, 200);
            const list = await request(app).get("/api/notifications").set(ownerHeaders);
            assert.equal(list.status, 200);
            assert.equal(list.body.meta.total, 3);
            assert.equal(list.body.data.unreadCount, 3);
            assert.ok(
                !list.body.data.notifications.some(
                    (item: { actor: { id: string }; postId: string; type: string }) =>
                        item.type === "like" &&
                        item.actor.id === actor._id.toString() &&
                        item.postId === post._id.toString(),
                ),
            );
        } finally {
            // Только временная база с уникальным именем.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
