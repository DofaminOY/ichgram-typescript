import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { commentModel } from "../src/models/commentModel.js";
import { notificationModel } from "../src/models/notificationModel.js";
import { postModel } from "../src/models/postModel.js";
import { userModel } from "../src/models/userModel.js";

/** Запрещает изменение и удаление комментариев без действительного JWT. */
test("comment editing and deletion require authorization", async () => {
    const app = createApp();
    const url = "/api/posts/507f1f77bcf86cd799439011/comments/507f1f77bcf86cd799439012";
    const edited = await request(app).patch(url).send({ text: "Changed" });
    const deleted = await request(app).delete(url);
    assert.equal(edited.status, 401);
    assert.equal(deleted.status, 401);
});

/** Проверяет авторство, даты редактирования, приватность данных и удаление уведомления. */
test(
    "only comment author can edit or delete, and editedAt is persisted",
    { timeout: 20000 },
    async () => {
        const databaseName = `ichgram_comments_manage_${randomUUID().replaceAll("-", "")}`;
        const uri = `mongodb://127.0.0.1:27017/${databaseName}`;
        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "comment-management-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

        try {
            await Promise.all([
                userModel.init(),
                postModel.init(),
                commentModel.init(),
                notificationModel.init(),
            ]);
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const owner = await userModel.create({
                email: "comment-post-owner@example.com",
                username: "comment_post_owner",
                fullName: "Post Owner",
                passwordHash,
            });
            const author = await userModel.create({
                email: "comment-author@example.com",
                username: "comment_author",
                fullName: "Comment Author",
                passwordHash,
            });
            const post = await postModel.create({
                author: owner._id,
                image: "data:image/png;base64,AA==",
                caption: "Test post",
            });
            const postUrl = `/api/posts/${post._id}`;
            const app = createApp();
            const asAuthor = {
                Authorization: `Bearer ${await testAccessToken(author._id.toString())}`,
            };
            const asOwner = {
                Authorization: `Bearer ${await testAccessToken(owner._id.toString())}`,
            };

            const created = await request(app)
                .post(`${postUrl}/comments`)
                .set(asAuthor)
                .send({ text: "Original comment" });
            assert.equal(created.status, 201);
            const commentId: string = created.body.data.comment.id;
            const commentUrl = `${postUrl}/comments/${commentId}`;
            const originalCreatedAt = created.body.data.comment.createdAt;
            assert.equal(created.body.data.comment.editedAt, null);
            assert.equal(await notificationModel.countDocuments({ comment: commentId }), 1);

            const notOwnerEdit = await request(app)
                .patch(commentUrl)
                .set(asOwner)
                .send({ text: "Someone else's change" });
            const notOwnerDelete = await request(app).delete(commentUrl).set(asOwner);
            assert.equal(notOwnerEdit.status, 403);
            assert.equal(notOwnerDelete.status, 403);

            const invalid = await request(app)
                .patch(commentUrl)
                .set(asAuthor)
                .send({ text: "   " });
            assert.equal(invalid.status, 400);
            const invalidId = await request(app)
                .delete(`${postUrl}/comments/not-an-id`)
                .set(asAuthor);
            assert.equal(invalidId.status, 400);

            const edited = await request(app)
                .patch(commentUrl)
                .set(asAuthor)
                .send({ text: "  Updated comment  " });
            assert.equal(edited.status, 200);
            const changed = edited.body.data.comment;
            assert.equal(changed.text, "Updated comment");
            assert.equal(changed.createdAt, originalCreatedAt);
            assert.ok(Date.parse(changed.editedAt) >= Date.parse(originalCreatedAt));
            assert.equal(changed.author.id, author._id.toString());
            assert.equal(changed.author.email, undefined);
            assert.equal(changed.author.passwordHash, undefined);

            // Повторная правка не меняет createdAt и не начинает новые десять минут.
            const editedAgain = await request(app)
                .patch(commentUrl)
                .set(asAuthor)
                .send({ text: "Updated comment again" });
            assert.equal(editedAgain.status, 200);
            assert.equal(editedAgain.body.data.comment.createdAt, originalCreatedAt);
            assert.equal(editedAgain.body.data.comment.text, "Updated comment again");
            assert.ok(
                Date.parse(editedAgain.body.data.comment.editedAt) >= Date.parse(changed.editedAt),
            );

            const fetched = await request(app).get(`${postUrl}/comments`).set(asAuthor);
            assert.equal(fetched.status, 200);
            assert.equal(
                fetched.body.data.comments[0].editedAt,
                editedAgain.body.data.comment.editedAt,
            );

            // Сдвигаем дату создания записи более чем на десять минут назад.
            // Изменение выполняется в тестовой базе через native collection, так как Mongoose
            // защищает createdAt от обычного редактирования.
            await commentModel.collection.updateOne(
                { _id: new mongoose.Types.ObjectId(commentId) },
                { $set: { createdAt: new Date(Date.now() - 11 * 60 * 1000) } },
            );
            const expired = await request(app)
                .patch(commentUrl)
                .set(asAuthor)
                .send({ text: "Too late to edit" });
            assert.equal(expired.status, 403);
            assert.equal(expired.body.error.code, "COMMENT_EDIT_WINDOW_EXPIRED");
            const unchanged = await commentModel.findById(commentId).lean();
            assert.equal(unchanged?.text, "Updated comment again");

            // Право на удаление остаётся после истечения срока редактирования.
            const deleted = await request(app).delete(commentUrl).set(asAuthor);
            assert.equal(deleted.status, 200);
            assert.equal(deleted.body.data.deleted, true);
            assert.equal(await commentModel.countDocuments({ _id: commentId }), 0);
            assert.equal(await notificationModel.countDocuments({ comment: commentId }), 0);

            const repeated = await request(app).delete(commentUrl).set(asAuthor);
            assert.equal(repeated.status, 404);
            const finalPost = await request(app).get(postUrl).set(asAuthor);
            assert.equal(finalPost.body.data.post.commentsCount, 0);
        } finally {
            // Удаляем только базу этого теста, не затрагивая пользовательские данные.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
