import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { commentModel } from "../src/models/commentModel.js";
import { likeModel } from "../src/models/likeModel.js";
import { postModel } from "../src/models/postModel.js";
import { userModel } from "../src/models/userModel.js";
import { validateCommentInput } from "../src/validators/commentValidators.js";

/** Проверяет ограничения длины и запрет на подмену автора комментария. */
test("comment validator restricts text and forbids extra fields", () => {
    const invalid = validateCommentInput({ text: "  ", author: "somebody" });
    assert.equal(invalid.valid, false);
    if (invalid.valid) return;
    assert.ok(invalid.fields.text);
    assert.ok(invalid.fields.body);

    const tooLong = validateCommentInput({ text: "x".repeat(1001) });
    assert.equal(tooLong.valid, false);

    const valid = validateCommentInput({ text: "  Great photo!  " });
    assert.equal(valid.valid, true);
    if (valid.valid) assert.equal(valid.data.text, "Great photo!");
});

/** Проверяет обязательный JWT на маршрутах взаимодействий. */
test("likes and comments routes reject anonymous requests", async () => {
    const postId = "507f1f77bcf86cd799439011";
    const app = createApp();
    const putLike = await request(app).put(`/api/posts/${postId}/like`);
    const deleteLike = await request(app).delete(`/api/posts/${postId}/like`);
    const listLikes = await request(app).get(`/api/posts/${postId}/likes`);
    const createComment = await request(app)
        .post(`/api/posts/${postId}/comments`)
        .send({ text: "Hi" });
    const listComments = await request(app).get(`/api/posts/${postId}/comments`);
    for (const response of [putLike, deleteLike, listLikes, createComment, listComments]) {
        assert.equal(response.status, 401);
    }
});

/** Проверяет лайки, комментарии, счётчики, пагинацию и защиту полей. */
test(
    "likes are idempotent and comments persist with safe author data",
    { timeout: 20000 },
    async () => {
        const name = `ichgram_interactions_${randomUUID().replaceAll("-", "")}`;
        const uri = `mongodb://127.0.0.1:27017/${name}`;
        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "interactions-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

        try {
            await Promise.all([
                userModel.init(),
                postModel.init(),
                likeModel.init(),
                commentModel.init(),
            ]);
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const owner = await userModel.create({
                email: "owner@example.com",
                username: "like_owner",
                fullName: "Post Owner",
                passwordHash,
            });
            const other = await userModel.create({
                email: "other@example.com",
                username: "like_other",
                fullName: "Other User",
                passwordHash,
            });
            const post = await postModel.create({
                author: owner._id,
                caption: "Photo",
                image: "data:image/png;base64,AA==",
            });
            const app = createApp();
            const token = await testAccessToken(owner._id.toString());
            const otherToken = await testAccessToken(other._id.toString());
            const postUrl = `/api/posts/${post._id}`;

            const invalidId = await request(app)
                .get("/api/posts/bad/likes")
                .set("Authorization", `Bearer ${token}`);
            assert.equal(invalidId.status, 400);

            const absent = await request(app)
                .put("/api/posts/507f1f77bcf86cd799439011/like")
                .set("Authorization", `Bearer ${token}`);
            assert.equal(absent.status, 404);

            const first = await request(app)
                .put(`${postUrl}/like`)
                .set("Authorization", `Bearer ${token}`);
            const repeated = await request(app)
                .put(`${postUrl}/like`)
                .set("Authorization", `Bearer ${token}`);
            assert.equal(first.status, 200);
            assert.equal(repeated.status, 200);
            assert.equal(repeated.body.data.likesCount, 1);
            assert.equal(await likeModel.countDocuments({ post: post._id }), 1);

            const second = await request(app)
                .put(`${postUrl}/like`)
                .set("Authorization", `Bearer ${otherToken}`);
            assert.equal(second.status, 200);
            assert.equal(second.body.data.likesCount, 2);

            const liked = await request(app)
                .get(`${postUrl}/likes?page=1&limit=1`)
                .set("Authorization", `Bearer ${token}`);
            assert.equal(liked.status, 200);
            assert.equal(liked.body.data.likesCount, 2);
            assert.equal(liked.body.data.users.length, 1);
            assert.equal(liked.body.meta.total, 2);
            assert.equal(liked.body.meta.hasMore, true);
            assert.equal(liked.body.data.users[0].email, undefined);
            assert.equal(liked.body.data.users[0].passwordHash, undefined);

            const invalidPagination = await request(app)
                .get(`${postUrl}/likes?limit=100`)
                .set("Authorization", `Bearer ${token}`);
            assert.equal(invalidPagination.status, 400);

            const unlike = await request(app)
                .delete(`${postUrl}/like`)
                .set("Authorization", `Bearer ${token}`);
            const repeatedUnlike = await request(app)
                .delete(`${postUrl}/like`)
                .set("Authorization", `Bearer ${token}`);
            assert.equal(unlike.status, 200);
            assert.equal(repeatedUnlike.status, 200);
            assert.equal(repeatedUnlike.body.data.likesCount, 1);

            const empty = await request(app)
                .get(`${postUrl}/comments`)
                .set("Authorization", `Bearer ${token}`);
            assert.equal(empty.status, 200);
            assert.equal(empty.body.data.comments.length, 0);

            const invalidComment = await request(app)
                .post(`${postUrl}/comments`)
                .set("Authorization", `Bearer ${otherToken}`)
                .send({ text: " ", author: owner._id.toString() });
            assert.equal(invalidComment.status, 400);
            assert.ok(invalidComment.body.error.fields.text);

            const created = await request(app)
                .post(`${postUrl}/comments`)
                .set("Authorization", `Bearer ${otherToken}`)
                .send({ text: "  Nice photo!  " });
            assert.equal(created.status, 201);
            assert.equal(created.body.data.comment.text, "Nice photo!");
            assert.equal(created.body.data.comment.author.id, other._id.toString());
            assert.equal(created.body.data.comment.author.email, undefined);
            assert.equal(created.body.data.comment.author.passwordHash, undefined);

            const another = await request(app)
                .post(`${postUrl}/comments`)
                .set("Authorization", `Bearer ${token}`)
                .send({ text: "Thank you!" });
            assert.equal(another.status, 201);

            const comments = await request(app)
                .get(`${postUrl}/comments?page=1&limit=1`)
                .set("Authorization", `Bearer ${token}`);
            assert.equal(comments.status, 200);
            assert.equal(comments.body.data.comments.length, 1);
            assert.equal(comments.body.meta.total, 2);
            assert.equal(comments.body.meta.hasMore, true);

            const postDetails = await request(app)
                .get(postUrl)
                .set("Authorization", `Bearer ${otherToken}`);
            assert.equal(postDetails.status, 200);
            assert.equal(postDetails.body.data.post.likesCount, 1);
            assert.equal(postDetails.body.data.post.commentsCount, 2);
            assert.equal(postDetails.body.data.post.isLiked, true);
        } finally {
            // Удаляем только отдельную временную базу интеграционного теста.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
