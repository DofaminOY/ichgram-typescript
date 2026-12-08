import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { followModel } from "../src/models/followModel.js";
import { postModel } from "../src/models/postModel.js";
import { userModel } from "../src/models/userModel.js";

/** Отсекает неверный ID до обращения к базе данных. */
test("GET /users/:userId rejects an invalid ID", async () => {
    const response = await request(createApp()).get("/api/users/not-an-id");

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "INVALID_USER_ID");
});

/** Проверяет профиль, счётчики и отсутствие приватных полей в ответе. */
test("GET /users/:userId returns a safe profile and real counts", { timeout: 20000 }, async () => {
    const databaseName = `ichgram_users_test_${randomUUID().replaceAll("-", "")}`;
    const uri = `mongodb://127.0.0.1:27017/${databaseName}`;

    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

    try {
        await Promise.all([userModel.init(), postModel.init(), followModel.init()]);

        const passwordHash = await bcrypt.hash("TestPassword123!", 4);
        const users = await userModel.create([
            {
                email: "profile@example.com",
                username: "profile_user",
                fullName: "Profile User",
                passwordHash,
            },
            {
                email: "follower1@example.com",
                username: "follower_one",
                fullName: "Follower One",
                passwordHash,
            },
            {
                email: "follower2@example.com",
                username: "follower_two",
                fullName: "Follower Two",
                passwordHash,
            },
            {
                email: "following@example.com",
                username: "following_user",
                fullName: "Following User",
                passwordHash,
            },
        ]);

        const [profile, follower1, follower2, following] = users;
        assert.ok(profile && follower1 && follower2 && following);

        await postModel.create([
            { author: profile._id, caption: "First", image: "data:image/png;base64,AA==" },
            { author: profile._id, caption: "Second", image: "data:image/png;base64,AA==" },
        ]);

        await followModel.create([
            { follower: follower1._id, following: profile._id },
            { follower: follower2._id, following: profile._id },
            { follower: profile._id, following: following._id },
        ]);

        const response = await request(createApp()).get(`/api/users/${profile._id}`);

        assert.equal(response.status, 200);
        assert.equal(response.body.data.user.id, profile._id.toString());
        assert.equal(response.body.data.user.username, "profile_user");
        assert.equal(response.body.data.user.fullName, "Profile User");
        assert.equal(response.body.data.user.email, undefined);
        assert.equal(response.body.data.user.passwordHash, undefined);
        assert.deepEqual(response.body.data.counts, {
            posts: 2,
            followers: 2,
            following: 1,
        });

        const missing = await request(createApp()).get("/api/users/507f1f77bcf86cd799439011");

        assert.equal(missing.status, 404);
        assert.equal(missing.body.error.code, "USER_NOT_FOUND");
    } finally {
        // Удаляем только базу, созданную этим тестом.
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
