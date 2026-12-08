import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { followModel } from "../src/models/followModel.js";
import { userModel } from "../src/models/userModel.js";

/** Проверяет JWT на изменении подписок и поиске пользователей. */
test("follow and search routes require JWT where needed", async () => {
    const app = createApp();
    const userId = "507f1f77bcf86cd799439011";

    const follow = await request(app).put(`/api/users/${userId}/follow`);
    const unfollow = await request(app).delete(`/api/users/${userId}/follow`);
    const search = await request(app).get("/api/search/users?q=user");

    assert.equal(follow.status, 401);
    assert.equal(unfollow.status, 401);
    assert.equal(search.status, 401);
});

/** Проверяет самоподписку, идемпотентность, списки и безопасный поиск. */
test(
    "follows and search users use safe profiles and correct counts",
    { timeout: 20000 },
    async () => {
        const name = `ichgram_follows_${randomUUID().replaceAll("-", "")}`;
        const uri = `mongodb://127.0.0.1:27017/${name}`;
        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "follows-search-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

        try {
            await Promise.all([userModel.init(), followModel.init()]);
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const owner = await userModel.create({
                email: "owner@example.com",
                username: "follow_owner",
                fullName: "Photo Owner",
                passwordHash,
            });
            const first = await userModel.create({
                email: "first@example.com",
                username: "follow_first",
                fullName: "First Member",
                passwordHash,
            });
            const second = await userModel.create({
                email: "second@example.com",
                username: "follow_second",
                fullName: "Second Member",
                passwordHash,
            });
            const regexUser = await userModel.create({
                email: "regex@example.com",
                username: "regex_member",
                fullName: "A.* Literal",
                passwordHash,
            });

            const app = createApp();
            const ownerId = owner._id.toString();
            const ownerToken = await testAccessToken(ownerId);
            const firstToken = await testAccessToken(first._id.toString());
            const secondToken = await testAccessToken(second._id.toString());
            const bearerOwner = { Authorization: `Bearer ${ownerToken}` };
            const bearerFirst = { Authorization: `Bearer ${firstToken}` };
            const bearerSecond = { Authorization: `Bearer ${secondToken}` };
            const followUrl = `/api/users/${ownerId}/follow`;

            const invalid = await request(app).put("/api/users/bad/follow").set(bearerFirst);
            assert.equal(invalid.status, 400);
            assert.equal(invalid.body.error.code, "INVALID_USER_ID");
            const missing = await request(app)
                .put("/api/users/507f1f77bcf86cd799439011/follow")
                .set(bearerFirst);
            assert.equal(missing.status, 404);
            const own = await request(app).put(followUrl).set(bearerOwner);
            assert.equal(own.status, 400);
            assert.equal(own.body.error.code, "SELF_FOLLOW");

            const created = await request(app).put(followUrl).set(bearerFirst);
            const repeated = await request(app).put(followUrl).set(bearerFirst);
            assert.equal(created.status, 200);
            assert.equal(repeated.status, 200);
            assert.equal(repeated.body.data.isFollowing, true);
            assert.equal(repeated.body.data.followersCount, 1);
            assert.equal(
                await followModel.countDocuments({ follower: first._id, following: owner._id }),
                1,
            );

            const secondFollow = await request(app).put(followUrl).set(bearerSecond);
            assert.equal(secondFollow.status, 200);
            assert.equal(secondFollow.body.data.followersCount, 2);

            const ownerFollows = await request(app)
                .put(`/api/users/${regexUser._id}/follow`)
                .set(bearerOwner);
            assert.equal(ownerFollows.status, 200);

            const followers = await request(app).get(
                `/api/users/${ownerId}/followers?page=1&limit=1`,
            );
            assert.equal(followers.status, 200);
            assert.equal(followers.body.data.followers.length, 1);
            assert.equal(followers.body.meta.total, 2);
            assert.equal(followers.body.meta.hasMore, true);
            assert.equal(followers.body.data.followers[0].email, undefined);
            assert.equal(followers.body.data.followers[0].passwordHash, undefined);

            const following = await request(app).get(`/api/users/${ownerId}/following`);
            assert.equal(following.status, 200);
            assert.equal(following.body.meta.total, 1);
            assert.equal(following.body.data.following[0].username, "regex_member");
            assert.equal(following.body.data.following[0].email, undefined);

            const profile = await request(app).get(`/api/users/${ownerId}`);
            assert.equal(profile.status, 200);
            assert.equal(profile.body.data.counts.followers, 2);
            assert.equal(profile.body.data.counts.following, 1);

            const badPage = await request(app).get(`/api/users/${ownerId}/followers?limit=51`);
            assert.equal(badPage.status, 400);
            const badId = await request(app).get("/api/users/bad/following");
            assert.equal(badId.status, 400);

            const byUsername = await request(app)
                .get("/api/search/users?q=follow_")
                .set(bearerFirst);
            assert.equal(byUsername.status, 200);
            assert.equal(byUsername.body.meta.total, 3);
            assert.equal(byUsername.body.data.users.length, 3);
            assert.equal(byUsername.body.data.users[0].email, undefined);
            assert.equal(byUsername.body.data.users[0].passwordHash, undefined);
            const byName = await request(app)
                .get("/api/search/users?q=second%20member")
                .set(bearerFirst);
            assert.equal(byName.status, 200);
            assert.equal(byName.body.meta.total, 1);
            assert.equal(byName.body.data.users[0].id, second._id.toString());

            // Символы регулярного выражения должны трактоваться как обычный текст.
            const regexSearch = await request(app)
                .get("/api/search/users?q=A.%2A")
                .set(bearerFirst);
            assert.equal(regexSearch.status, 200);
            assert.equal(regexSearch.body.meta.total, 1);
            assert.equal(regexSearch.body.data.users[0].id, regexUser._id.toString());

            const searchPagination = await request(app)
                .get("/api/search/users?q=follow_&page=2&limit=1")
                .set(bearerFirst);
            assert.equal(searchPagination.status, 200);
            assert.equal(searchPagination.body.data.users.length, 1);
            assert.equal(searchPagination.body.meta.total, 3);
            assert.equal(searchPagination.body.meta.hasMore, true);

            const emptyQuery = await request(app).get("/api/search/users").set(bearerFirst);
            const invalidLimit = await request(app)
                .get("/api/search/users?q=abc&limit=100")
                .set(bearerFirst);
            assert.equal(emptyQuery.status, 400);
            assert.equal(invalidLimit.status, 400);

            const removed = await request(app).delete(followUrl).set(bearerFirst);
            const removedAgain = await request(app).delete(followUrl).set(bearerFirst);
            assert.equal(removed.status, 200);
            assert.equal(removedAgain.status, 200);
            assert.equal(removedAgain.body.data.followersCount, 1);
            assert.equal(
                await followModel.countDocuments({ follower: first._id, following: owner._id }),
                0,
            );

            const ownerAfter = await request(app).get(`/api/users/${ownerId}`);
            assert.equal(ownerAfter.body.data.counts.followers, 1);
        } finally {
            // Удаляем только отдельную временную базу интеграционного теста.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
