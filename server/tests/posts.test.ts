import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { postModel } from "../src/models/postModel.js";
import { userModel } from "../src/models/userModel.js";
import { likeModel } from "../src/models/likeModel.js";
import { commentModel } from "../src/models/commentModel.js";
import { notificationModel } from "../src/models/notificationModel.js";
import { validatePostInput } from "../src/validators/postValidators.js";

const tinyPng = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8kZLkAAAAASUVORK5CYII=",
    "base64",
);

/** Валидатор запрещает подменять автора и ограничивает подпись. */
test("post validator rejects forbidden fields and too-long captions", () => {
    const invalid = validatePostInput({ author: "someone", caption: "x".repeat(2201) });
    assert.equal(invalid.valid, false);
    if (invalid.valid) return;
    assert.ok(invalid.fields.caption);
    assert.ok(invalid.fields.body);

    const valid = validatePostInput({ caption: "  Hello!  " });
    assert.equal(valid.valid, true);
    if (valid.valid) assert.equal(valid.data.caption, "Hello!");
});

/** Защищает создание постов проверенным JWT. */
test("POST /posts requires authentication", async () => {
    const response = await request(createApp())
        .post("/api/posts")
        .attach("image", tinyPng, { filename: "post.png", contentType: "image/png" });
    assert.equal(response.status, 401);
});

/** Проверяет создание, выдачу, авторство, ошибки загрузки и удаление данных. */
test("posts CRUD, Home Feed, Explore and author list", { timeout: 20000 }, async () => {
    const name = `ichgram_posts_${randomUUID().replaceAll("-", "")}`;
    const uri = `mongodb://127.0.0.1:27017/${name}`;
    process.env.MONGO_URL = uri;
    process.env.JWT_SECRET = "posts-test-secret-not-for-production";
    process.env.JWT_EXPIRES_IN = "1d";
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

    try {
        await Promise.all([
            userModel.init(),
            postModel.init(),
            likeModel.init(),
            commentModel.init(),
            notificationModel.init(),
        ]);

        const passwordHash = await bcrypt.hash("TestPassword123!", 4);
        const owner = await userModel.create({
            email: "postowner@example.com",
            username: "post_owner",
            fullName: "Post Owner",
            passwordHash,
        });
        const stranger = await userModel.create({
            email: "postother@example.com",
            username: "post_other",
            fullName: "Post Other",
            passwordHash,
        });
        const token = await testAccessToken(owner._id.toString());
        const otherToken = await testAccessToken(stranger._id.toString());
        const app = createApp();

        const missingImage = await request(app)
            .post("/api/posts")
            .set("Authorization", `Bearer ${token}`)
            .send({ caption: "No image" });
        assert.equal(missingImage.status, 400);
        assert.equal(missingImage.body.error.code, "IMAGE_REQUIRED");

        const fakeImage = await request(app)
            .post("/api/posts")
            .set("Authorization", `Bearer ${token}`)
            .field("caption", "Don't save me")
            .attach("image", Buffer.from("fake image"), {
                filename: "fake.png",
                contentType: "image/png",
            });
        assert.equal(fakeImage.status, 415);

        const hugeImage = await request(app)
            .post("/api/posts")
            .set("Authorization", `Bearer ${token}`)
            .attach("image", Buffer.alloc(5 * 1024 * 1024 + 1), {
                filename: "huge.png",
                contentType: "image/png",
            });
        assert.equal(hugeImage.status, 413);

        const created = await request(app)
            .post("/api/posts")
            .set("Authorization", `Bearer ${token}`)
            .field("caption", "  My first photo  ")
            .attach("image", tinyPng, { filename: "post.png", contentType: "image/png" });
        assert.equal(created.status, 201);
        const postId: string = created.body.data.post.id;
        assert.equal(created.body.data.post.author.id, owner._id.toString());
        assert.equal(created.body.data.post.caption, "My first photo");
        assert.equal(created.body.data.post.isOwner, true);
        assert.equal(created.body.data.post.likesCount, 0);
        assert.ok(created.body.data.post.image.startsWith("data:image/png;base64,"));
        assert.equal(created.body.data.post.author.email, undefined);

        const read = await request(app)
            .get(`/api/posts/${postId}`)
            .set("Authorization", `Bearer ${token}`);
        assert.equal(read.status, 200);
        assert.equal(read.body.data.post.id, postId);

        const feed = await request(app)
            .get("/api/posts?page=1&limit=20")
            .set("Authorization", `Bearer ${token}`);
        assert.equal(feed.status, 200);
        assert.equal(feed.body.data.posts.length, 1);
        assert.equal(feed.body.meta.total, 1);
        assert.equal(feed.body.meta.hasMore, false);

        const explore = await request(app)
            .get("/api/posts/explore?limit=20")
            .set("Authorization", `Bearer ${token}`);
        assert.equal(explore.status, 200);
        assert.equal(explore.body.data.posts.length, 1);

        const excluded = await request(app)
            .get(`/api/posts/explore?exclude=${postId}`)
            .set("Authorization", `Bearer ${token}`);
        assert.equal(excluded.status, 200);
        assert.equal(excluded.body.data.posts.length, 0);

        const userPosts = await request(app).get(`/api/users/${owner._id}/posts`);
        assert.equal(userPosts.status, 200);
        assert.equal(userPosts.body.data.posts.length, 1);
        assert.equal(userPosts.body.data.posts[0].isLiked, false);

        const invalidId = await request(app)
            .get("/api/posts/not-an-id")
            .set("Authorization", `Bearer ${token}`);
        assert.equal(invalidId.status, 400);

        const forbiddenUpdate = await request(app)
            .patch(`/api/posts/${postId}`)
            .set("Authorization", `Bearer ${otherToken}`)
            .send({ caption: "Stolen" });
        assert.equal(forbiddenUpdate.status, 403);

        const updated = await request(app)
            .patch(`/api/posts/${postId}`)
            .set("Authorization", `Bearer ${token}`)
            .send({ caption: "Updated caption" });
        assert.equal(updated.status, 200);
        assert.equal(updated.body.data.post.caption, "Updated caption");

        const another = await request(app)
            .post("/api/posts")
            .set("Authorization", `Bearer ${token}`)
            .field("caption", "Second post")
            .attach("image", tinyPng, { filename: "post.png", contentType: "image/png" });
        assert.equal(another.status, 201);

        const secondPostId = another.body.data.post.id;
        await likeModel.create({ user: stranger._id, post: secondPostId });
        const comment = await commentModel.create({
            author: stranger._id,
            post: secondPostId,
            text: "Nice!",
        });
        await notificationModel.create({
            recipient: owner._id,
            actor: stranger._id,
            type: "comment",
            post: secondPostId,
            comment: comment._id,
        });

        const withCounters = await request(app)
            .get(`/api/posts/${secondPostId}`)
            .set("Authorization", `Bearer ${otherToken}`);
        assert.equal(withCounters.body.data.post.likesCount, 1);
        assert.equal(withCounters.body.data.post.commentsCount, 1);
        assert.equal(withCounters.body.data.post.isLiked, true);
        assert.equal(withCounters.body.data.post.isOwner, false);

        const forbiddenDelete = await request(app)
            .delete(`/api/posts/${secondPostId}`)
            .set("Authorization", `Bearer ${otherToken}`);
        assert.equal(forbiddenDelete.status, 403);

        const deleted = await request(app)
            .delete(`/api/posts/${secondPostId}`)
            .set("Authorization", `Bearer ${token}`);
        assert.equal(deleted.status, 200);
        assert.equal(deleted.body.data.deleted, true);
        assert.equal(await postModel.countDocuments({ _id: secondPostId }), 0);
        assert.equal(await likeModel.countDocuments({ post: secondPostId }), 0);
        assert.equal(await commentModel.countDocuments({ post: secondPostId }), 0);
        assert.equal(await notificationModel.countDocuments({ post: secondPostId }), 0);
    } finally {
        // Удаляем исключительно временную базу этого теста.
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
