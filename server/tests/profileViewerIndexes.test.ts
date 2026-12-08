import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { commentModel } from "../src/models/commentModel.js";
import { followModel } from "../src/models/followModel.js";
import { likeModel } from "../src/models/likeModel.js";
import { postModel } from "../src/models/postModel.js";
import { userModel } from "../src/models/userModel.js";

/** Проверяет индексы, необходимые для сортировки лент и связанных списков. */
test("feed, comments, likes and follows have query indexes", () => {
    const hasIndex = (
        indexes: ReadonlyArray<readonly [object, unknown]>,
        expected: Record<string, number>,
    ) => indexes.some(([fields]) => JSON.stringify(fields) === JSON.stringify(expected));

    assert.ok(hasIndex(postModel.schema.indexes(), { createdAt: -1, _id: -1 }));
    assert.ok(hasIndex(postModel.schema.indexes(), { author: 1, createdAt: -1, _id: -1 }));
    assert.ok(hasIndex(commentModel.schema.indexes(), { post: 1, createdAt: 1, _id: 1 }));
    assert.ok(hasIndex(likeModel.schema.indexes(), { post: 1, createdAt: -1, _id: -1 }));
    assert.ok(hasIndex(followModel.schema.indexes(), { following: 1, createdAt: -1, _id: -1 }));
    assert.ok(hasIndex(followModel.schema.indexes(), { follower: 1, createdAt: -1, _id: -1 }));
});

/** Публичный профиль не требует токена, но JWT даёт корректные флаги Follow/Unfollow. */
test(
    "profile exposes current viewer follow state without leaking private data",
    { timeout: 20000 },
    async () => {
        const databaseName = `ichgram_profile_viewer_${randomUUID().replaceAll("-", "")}`;
        const uri = `mongodb://127.0.0.1:27017/${databaseName}`;
        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "profile-viewer-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

        try {
            await Promise.all([userModel.init(), followModel.init(), postModel.init()]);
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const owner = await userModel.create({
                email: "viewer-owner@example.com",
                username: "viewer_owner",
                fullName: "Owner",
                passwordHash,
            });
            const follower = await userModel.create({
                email: "viewer-follower@example.com",
                username: "viewer_follower",
                fullName: "Follower",
                passwordHash,
            });
            const stranger = await userModel.create({
                email: "viewer-stranger@example.com",
                username: "viewer_stranger",
                fullName: "Stranger",
                passwordHash,
            });

            await followModel.create({ follower: follower._id, following: owner._id });
            const app = createApp();
            const url = `/api/users/${owner._id}`;
            const asUser = async (id: string) => ({
                Authorization: `Bearer ${await testAccessToken(id)}`,
            });

            const guest = await request(app).get(url);
            assert.equal(guest.status, 200);
            assert.equal(guest.body.data.isFollowing, false);
            assert.equal(guest.body.data.isSelf, false);
            assert.equal(guest.body.data.counts.followers, 1);

            const subscribed = await request(app)
                .get(url)
                .set(await asUser(follower._id.toString()));
            assert.equal(subscribed.status, 200);
            assert.equal(subscribed.body.data.isFollowing, true);
            assert.equal(subscribed.body.data.isSelf, false);
            assert.equal(subscribed.body.data.user.email, undefined);
            assert.equal(subscribed.body.data.user.passwordHash, undefined);

            const ownProfile = await request(app)
                .get(url)
                .set(await asUser(owner._id.toString()));
            assert.equal(ownProfile.status, 200);
            assert.equal(ownProfile.body.data.isFollowing, false);
            assert.equal(ownProfile.body.data.isSelf, true);

            const otherProfile = await request(app)
                .get(url)
                .set(await asUser(stranger._id.toString()));
            assert.equal(otherProfile.status, 200);
            assert.equal(otherProfile.body.data.isFollowing, false);
            assert.equal(otherProfile.body.data.isSelf, false);

            const badToken = await request(app).get(url).set("Authorization", "Bearer invalid");
            assert.equal(badToken.status, 401);
        } finally {
            // Удаляем только временную тестовую базу, не изменяя данные проекта.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
