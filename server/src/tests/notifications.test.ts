import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { testAccessToken } from "./sessionTestHelper.js";
import { commentModel } from "../models/commentModel.js";
import { followModel } from "../models/followModel.js";
import { likeModel } from "../models/likeModel.js";
import { notificationModel } from "../models/notificationModel.js";
import { postModel } from "../models/postModel.js";
import { userModel } from "../models/userModel.js";

/** Проверяет, что анонимный пользователь не видит и не изменяет уведомления. */
test("notification routes require authorization", async () => {
    const app = createApp();
    const list = await request(app).get("/api/notifications");
    const read = await request(app).patch("/api/notifications/507f1f77bcf86cd799439011/read");
    assert.equal(list.status, 401);
    assert.equal(read.status, 401);
});

/** Проверяет события, отсутствие дубликатов, приватность и чтение уведомлений. */
test("follow, like and comment create private notifications", { timeout: 20000 }, async () => {
    const name = `ichgram_notifications_${randomUUID().replaceAll("-", "")}`;
    const uri = `mongodb://127.0.0.1:27017/${name}`;
    process.env.MONGO_URL = uri;
    process.env.JWT_SECRET = "notifications-test-secret-not-for-production";
    process.env.JWT_EXPIRES_IN = "1d";
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

    try {
        await Promise.all([
            userModel.init(),
            postModel.init(),
            likeModel.init(),
            commentModel.init(),
            followModel.init(),
            notificationModel.init(),
        ]);

        const passwordHash = await bcrypt.hash("TestPassword123!", 4);
        const owner = await userModel.create({
            email: "owner@example.com",
            username: "notif_owner",
            fullName: "Notification Owner",
            passwordHash,
        });
        const actor = await userModel.create({
            email: "actor@example.com",
            username: "notif_actor",
            fullName: "Notification Actor",
            passwordHash,
        });
        const post = await postModel.create({
            author: owner._id,
            caption: "Photo",
            image: "data:image/png;base64,AA==",
        });

        const app = createApp();
        const ownerHeaders = {
            Authorization: `Bearer ${await testAccessToken(owner._id.toString())}`,
        };
        const actorHeaders = {
            Authorization: `Bearer ${await testAccessToken(actor._id.toString())}`,
        };
        const postUrl = `/api/posts/${post._id}`;
        const followUrl = `/api/users/${owner._id}/follow`;

        // Одна подписка и один лайк дают по одному уведомлению даже при повторе.
        assert.equal((await request(app).put(followUrl).set(actorHeaders)).status, 200);
        assert.equal((await request(app).put(followUrl).set(actorHeaders)).status, 200);
        assert.equal((await request(app).put(`${postUrl}/like`).set(actorHeaders)).status, 200);
        assert.equal((await request(app).put(`${postUrl}/like`).set(actorHeaders)).status, 200);
        const comment = await request(app)
            .post(`${postUrl}/comments`)
            .set(actorHeaders)
            .send({ text: "Beautiful photo!" });
        assert.equal(comment.status, 201);

        assert.equal(await notificationModel.countDocuments({ recipient: owner._id }), 3);
        assert.equal(
            await notificationModel.countDocuments({ recipient: owner._id, type: "follow" }),
            1,
        );
        assert.equal(
            await notificationModel.countDocuments({ recipient: owner._id, type: "like" }),
            1,
        );
        assert.equal(
            await notificationModel.countDocuments({ recipient: owner._id, type: "comment" }),
            1,
        );

        // Собственные действия владельца поста не порождают уведомлений самому себе.
        assert.equal((await request(app).put(`${postUrl}/like`).set(ownerHeaders)).status, 200);
        assert.equal(
            (
                await request(app)
                    .post(`${postUrl}/comments`)
                    .set(ownerHeaders)
                    .send({ text: "My comment" })
            ).status,
            201,
        );
        assert.equal(await notificationModel.countDocuments({ recipient: owner._id }), 3);

        const list = await request(app).get("/api/notifications?page=1&limit=2").set(ownerHeaders);
        assert.equal(list.status, 200);
        assert.equal(list.body.data.notifications.length, 2);
        assert.equal(list.body.data.unreadCount, 3);
        assert.equal(list.body.meta.total, 3);
        assert.equal(list.body.meta.hasMore, true);
        for (const item of list.body.data.notifications) {
            assert.equal(item.actor.id, actor._id.toString());
            assert.equal(item.actor.email, undefined);
            assert.equal(item.actor.passwordHash, undefined);
            assert.equal(item.isRead, false);
        }

        const all = await request(app).get("/api/notifications").set(ownerHeaders);
        assert.equal(all.status, 200);
        const types = all.body.data.notifications.map((item: { type: string }) => item.type).sort();
        assert.deepEqual(types, ["comment", "follow", "like"]);

        // Расширенная выдача содержит реальные изображения только связанных постов.
        const withPreviews = await request(app)
            .get("/api/notifications?limit=8&includePreviews=true")
            .set(ownerHeaders);
        assert.equal(withPreviews.status, 200);
        for (const item of withPreviews.body.data.notifications) {
            assert.equal(item.postImage, item.type === "follow" ? null : post.image);
        }
        assert.equal(
            (
                await request(app)
                    .get("/api/notifications?limit=9&includePreviews=true")
                    .set(ownerHeaders)
            ).status,
            400,
        );
        const foreignPreviews = await request(app)
            .get("/api/notifications?limit=8&includePreviews=true")
            .set(actorHeaders);
        assert.equal(foreignPreviews.body.data.notifications.length, 0);

        const commentNotification = all.body.data.notifications.find(
            (item: { type: string }) => item.type === "comment",
        );
        assert.equal(commentNotification.postId, post._id.toString());
        assert.equal(commentNotification.commentId, comment.body.data.comment.id);
        const id: string = commentNotification.id;

        // Чужие уведомления нельзя перечислять или помечать прочитанными.
        const anotherList = await request(app).get("/api/notifications").set(actorHeaders);
        assert.equal(anotherList.status, 200);
        assert.equal(anotherList.body.data.notifications.length, 0);
        const foreignRead = await request(app)
            .patch(`/api/notifications/${id}/read`)
            .set(actorHeaders);
        assert.equal(foreignRead.status, 404);

        const badId = await request(app).patch("/api/notifications/bad/read").set(ownerHeaders);
        assert.equal(badId.status, 400);
        const badPage = await request(app).get("/api/notifications?limit=51").set(ownerHeaders);
        assert.equal(badPage.status, 400);

        const firstRead = await request(app)
            .patch(`/api/notifications/${id}/read`)
            .set(ownerHeaders);
        const again = await request(app).patch(`/api/notifications/${id}/read`).set(ownerHeaders);
        assert.equal(firstRead.status, 200);
        assert.equal(firstRead.body.data.notification.isRead, true);
        assert.equal(again.status, 200);
        assert.equal(again.body.data.notification.readAt, firstRead.body.data.notification.readAt);
        const afterRead = await request(app).get("/api/notifications").set(ownerHeaders);
        assert.equal(afterRead.body.data.unreadCount, 2);

        // Удаление поста должно удалить связанные лайки, комментарии и уведомления.
        const removedPost = await request(app).delete(postUrl).set(ownerHeaders);
        assert.equal(removedPost.status, 200);
        assert.equal(await notificationModel.countDocuments({ post: post._id }), 0);
        const remaining = await request(app).get("/api/notifications").set(ownerHeaders);
        assert.equal(remaining.body.data.notifications.length, 1);
        assert.equal(remaining.body.data.notifications[0].type, "follow");
    } finally {
        // Удаляем только отдельную временную базу этого теста.
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
