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
import {
    validateCommentInput,
    validateCreateCommentInput,
} from "../src/validators/commentValidators.js";

test("reply validation accepts only text and a valid target ID at creation", () => {
    const id = "507f1f77bcf86cd799439011";
    assert.deepEqual(validateCreateCommentInput({ text: " Hi ", replyToCommentId: id }), {
        valid: true,
        data: { text: "Hi", replyToCommentId: id },
    });
    assert.equal(validateCreateCommentInput({ text: "Hi", replyToCommentId: null }).valid, false);
    assert.equal(
        validateCreateCommentInput({ text: "Hi", replyToCommentId: { $ne: null } }).valid,
        false,
    );
    assert.equal(validateCreateCommentInput({ text: "Hi", replyTo: id }).valid, false);
    assert.equal(validateCreateCommentInput({ text: "Hi", parentComment: id }).valid, false);
    assert.equal(validateCreateCommentInput({ text: "Hi", author: id }).valid, false);
    assert.equal(validateCommentInput({ text: "Hi", replyToCommentId: id }).valid, false);
});

test(
    "comment replies preserve one thread, author rights, timestamps and notifications",
    { timeout: 30000 },
    async () => {
        const uri = `mongodb://127.0.0.1:27017/ichgram_replies_${randomUUID().replaceAll("-", "")}`;
        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "comment-replies-test-secret-not-for-production";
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
            const makeUser = (username: string) =>
                userModel.create({
                    username,
                    email: `${username}@example.com`,
                    fullName: username,
                    passwordHash,
                });
            const owner = await makeUser("reply_owner");
            const author = await makeUser("reply_author");
            const visitor = await makeUser("reply_visitor");
            const post = await postModel.create({
                author: owner._id,
                image: "data:image/png;base64,AA==",
                caption: "Thread",
            });
            const otherPost = await postModel.create({
                author: owner._id,
                image: "data:image/png;base64,AA==",
                caption: "Other",
            });
            const asOwner = {
                Authorization: `Bearer ${await testAccessToken(owner._id.toString())}`,
            };
            const asAuthor = {
                Authorization: `Bearer ${await testAccessToken(author._id.toString())}`,
            };
            const asVisitor = {
                Authorization: `Bearer ${await testAccessToken(visitor._id.toString())}`,
            };
            const app = createApp();
            const url = `/api/posts/${post._id}/comments`;
            const root = await request(app).post(url).set(asAuthor).send({ text: "Original" });
            assert.equal(root.status, 201);
            const rootId: string = root.body.data.comment.id;
            assert.equal(root.body.data.comment.parentCommentId, null);
            assert.equal(root.body.data.comment.replyTo, null);
            const foreign = await request(app)
                .post(`/api/posts/${otherPost._id}/comments`)
                .set(asVisitor)
                .send({ text: "Cross-post", replyToCommentId: rootId });
            assert.equal(foreign.status, 404);
            const invalid = await request(app)
                .post(url)
                .set(asVisitor)
                .send({ text: "Invalid", replyToCommentId: "bad" });
            assert.equal(invalid.status, 400);
            assert.equal(
                (await request(app).post(url).send({ text: "Anon", replyToCommentId: rootId }))
                    .status,
                401,
            );

            const first = await request(app)
                .post(url)
                .set(asVisitor)
                .send({ text: "First reply", replyToCommentId: rootId });
            assert.equal(first.status, 201);
            const replyId: string = first.body.data.comment.id;
            assert.equal(first.body.data.comment.parentCommentId, rootId);
            assert.deepEqual(first.body.data.comment.replyTo, {
                id: author._id.toString(),
                username: author.username,
            });
            assert.equal(first.body.data.comment.author.id, visitor._id.toString());
            assert.equal(
                await notificationModel.countDocuments({
                    comment: replyId,
                    recipient: author._id,
                    type: "reply",
                }),
                1,
            );
            assert.equal(
                await notificationModel.countDocuments({
                    comment: replyId,
                    recipient: owner._id,
                    type: "comment",
                }),
                1,
            );
            const nested = await request(app)
                .post(url)
                .set(asOwner)
                .send({ text: "Reply to reply", replyToCommentId: replyId });
            assert.equal(nested.status, 201);
            const nestedId: string = nested.body.data.comment.id;
            assert.equal(nested.body.data.comment.parentCommentId, rootId);
            assert.deepEqual(nested.body.data.comment.replyTo, {
                id: visitor._id.toString(),
                username: visitor.username,
            });
            assert.equal(await notificationModel.countDocuments({ comment: nestedId }), 1);
            const initial = await request(app).get(`${url}?limit=1`).set(asAuthor);
            assert.equal(initial.body.data.comments[0].id, rootId);
            assert.equal(initial.body.meta.total, 3);
            assert.equal(initial.body.meta.hasMore, true);
            const cursor: string = initial.body.meta.nextCursor;
            assert.equal((await request(app).get(`${url}?cursor=bad`).set(asAuthor)).status, 400);

            assert.equal(
                (
                    await request(app)
                        .patch(`${url}/${replyId}`)
                        .set(asOwner)
                        .send({ text: "Forbidden" })
                ).status,
                403,
            );
            assert.equal(
                (await request(app).delete(`${url}/${replyId}`).set(asAuthor)).status,
                403,
            );
            assert.equal(
                (
                    await request(app)
                        .patch(`${url}/${replyId}`)
                        .set(asVisitor)
                        .send({ text: "Reparent", replyToCommentId: nestedId })
                ).status,
                400,
            );
            const edited = await request(app)
                .patch(`${url}/${replyId}`)
                .set(asVisitor)
                .send({ text: "Updated reply" });
            assert.equal(edited.status, 200);
            assert.equal(edited.body.data.comment.parentCommentId, rootId);
            assert.equal(edited.body.data.comment.replyTo.username, author.username);
            assert.equal(edited.body.data.comment.createdAt, first.body.data.comment.createdAt);
            assert.ok(edited.body.data.comment.editedAt);
            assert.equal(await notificationModel.countDocuments({ comment: replyId }), 2);
            await commentModel.collection.updateOne(
                { _id: new mongoose.Types.ObjectId(replyId) },
                { $set: { createdAt: new Date(Date.now() - 11 * 60 * 1000) } },
            );
            assert.equal(
                (
                    await request(app)
                        .patch(`${url}/${replyId}`)
                        .set(asVisitor)
                        .send({ text: "Expired" })
                ).status,
                403,
            );
            // Восстанавливаем дату только в тестовой БД для проверки курсора.
            await commentModel.collection.updateOne(
                { _id: new mongoose.Types.ObjectId(replyId) },
                { $set: { createdAt: new Date(first.body.data.comment.createdAt) } },
            );

            assert.equal((await request(app).delete(`${url}/${rootId}`).set(asAuthor)).status, 200);
            const next = await request(app)
                .get(url)
                .query({ limit: 1, page: 2, cursor })
                .set(asAuthor);
            assert.equal(next.status, 200);
            assert.equal(next.body.data.comments[0].id, replyId);
            assert.equal(await commentModel.countDocuments({ post: post._id }), 2);
            assert.equal(await notificationModel.countDocuments({ comment: rootId }), 0);
            const afterDelete = await request(app).get(url).set(asAuthor);
            assert.equal(afterDelete.body.data.comments.length, 2);
            assert.equal(afterDelete.body.data.comments[0].parentCommentId, rootId);
            assert.equal(
                (
                    await request(app)
                        .post(url)
                        .set(asVisitor)
                        .send({ text: "Deleted target", replyToCommentId: rootId })
                ).status,
                404,
            );
            const continued = await request(app)
                .post(url)
                .set(asAuthor)
                .send({ text: "Continue thread", replyToCommentId: nestedId });
            assert.equal(continued.status, 201);
            assert.equal(continued.body.data.comment.parentCommentId, rootId);
            assert.equal(
                (await request(app).delete(`${url}/${replyId}`).set(asVisitor)).status,
                200,
            );
            assert.equal(await notificationModel.countDocuments({ comment: replyId }), 0);
            const postDetails = await request(app).get(`/api/posts/${post._id}`).set(asAuthor);
            assert.equal(postDetails.body.data.post.commentsCount, 2);
            // Если адресат одновременно владелец поста, уведомление только одно.
            const ownerComment = await request(app)
                .post(url)
                .set(asOwner)
                .send({ text: "Owner root" });
            assert.equal(ownerComment.status, 201);
            const ownerRootId: string = ownerComment.body.data.comment.id;
            const toOwner = await request(app)
                .post(url)
                .set(asVisitor)
                .send({ text: "To owner", replyToCommentId: ownerRootId });
            assert.equal(toOwner.status, 201);
            assert.equal(
                await notificationModel.countDocuments({ comment: toOwner.body.data.comment.id }),
                1,
            );
            const selfReply = await request(app)
                .post(url)
                .set(asOwner)
                .send({ text: "Self reply", replyToCommentId: ownerRootId });
            assert.equal(selfReply.status, 201);
            assert.equal(
                await notificationModel.countDocuments({ comment: selfReply.body.data.comment.id }),
                0,
            );
            // Удаление поста очищает всю ветку и все уведомления, включая Reply.
            assert.equal(
                (await request(app).delete(`/api/posts/${post._id}`).set(asOwner)).status,
                200,
            );
            assert.equal(await commentModel.countDocuments({ post: post._id }), 0);
            assert.equal(await notificationModel.countDocuments({ post: post._id }), 0);
        } finally {
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
