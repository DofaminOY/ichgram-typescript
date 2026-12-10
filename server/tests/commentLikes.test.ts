import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { commentModel } from "../src/models/commentModel.js";
import { commentLikeModel } from "../src/models/commentLikeModel.js";
import { postModel } from "../src/models/postModel.js";
import { userModel } from "../src/models/userModel.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";

// Используем отдельную временную БД, не конфигурацию production.
test("comment reactions and ranked feed previews", { timeout: 60000 }, async (t) => {
    const uri = `mongodb://127.0.0.1:27017/ichgram_comment_likes_${randomUUID().replaceAll("-", "")}`;
    process.env.MONGO_URL = uri;
    process.env.JWT_SECRET = "comment-likes-test-secret-not-for-production";
    process.env.JWT_EXPIRES_IN = "1d";
    process.env.STORAGE_PROVIDER = "base64";
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    try {
        await Promise.all([
            userModel.init(),
            postModel.init(),
            commentModel.init(),
            commentLikeModel.init(),
        ]);
        const owner = await userModel.create({
            email: "owner@example.com",
            username: "owner",
            fullName: "Owner",
            passwordHash: "test-hash",
        });
        const other = await userModel.create({
            email: "other@example.com",
            username: "other",
            fullName: "Other",
            passwordHash: "test-hash",
        });
        const ownerToken = await testAccessToken(owner._id.toString());
        const otherToken = await testAccessToken(other._id.toString());
        const app = createApp();
        const bearer = (token = ownerToken) => `Bearer ${token}`;
        async function fixture() {
            const post = await postModel.create({
                author: owner._id,
                caption: "Photo",
                image: "data:image/png;base64,AA==",
            });
            const earlier = new Date(Date.now() - 5000);
            const later = new Date(Date.now() - 3000);
            const old = await commentModel.create({
                post: post._id,
                author: owner._id,
                text: "Old root",
                createdAt: earlier,
            });
            const recent = await commentModel.create({
                post: post._id,
                author: other._id,
                text: "New root",
                createdAt: later,
            });
            const reply = await commentModel.create({
                post: post._id,
                author: other._id,
                text: "Reply",
                parentComment: old._id,
                replyTo: owner._id,
            });
            const url = `/api/posts/${post._id}`;
            return { post, old, recent, reply, url };
        }
        async function preview(id: string, token = ownerToken) {
            const response = await request(app)
                .get("/api/posts?limit=50")
                .set("Authorization", bearer(token));
            assert.equal(response.status, 200);
            const post = response.body.data.posts.find((item: { id: string }) => item.id === id);
            assert.ok(post);
            return post;
        }
        await t.test("rejects anonymous, malformed and cross-post comment reactions", async () => {
            const f = await fixture();
            const foreign = await fixture();
            const likeUrl = `${f.url}/comments/${f.old._id}/like`;
            assert.equal((await request(app).put(likeUrl)).status, 401);
            assert.equal((await request(app).delete(likeUrl)).status, 401);
            assert.equal((await request(app).get(`${f.url}/comments/${f.old._id}`)).status, 401);
            assert.equal(
                (
                    await request(app)
                        .put(`${f.url}/comments/bad/like`)
                        .set("Authorization", bearer())
                ).status,
                400,
            );
            assert.equal(
                (
                    await request(app)
                        .put(`${f.url}/comments/${foreign.old._id}/like`)
                        .set("Authorization", bearer())
                ).status,
                404,
            );
            assert.equal(
                (
                    await request(app)
                        .get(`${f.url}/comments/${foreign.old._id}`)
                        .set("Authorization", bearer())
                ).status,
                404,
            );
            assert.equal(await commentLikeModel.countDocuments({ post: f.post._id }), 0);
        });
        await t.test(
            "uses the newest root at zero likes and returns null for empty posts",
            async () => {
                const f = await fixture();
                const empty = await postModel.create({
                    author: owner._id,
                    caption: "Empty",
                    image: "data:image/png;base64,AA==",
                });
                const ranked = await preview(f.post.id);
                assert.equal(ranked.previewComment.id, f.recent.id);
                assert.equal(ranked.commentsCount, 3);
                assert.equal(ranked.previewComment.likesCount, 0);
                assert.equal((await preview(empty.id)).previewComment, null);
            },
        );
        await t.test(
            "ranks by likes before time, excluding even highly liked replies",
            async () => {
                const f = await fixture();
                await commentLikeModel.create({
                    comment: f.old._id,
                    post: f.post._id,
                    user: owner._id,
                });
                await commentLikeModel.create([
                    { comment: f.reply._id, post: f.post._id, user: owner._id },
                    { comment: f.reply._id, post: f.post._id, user: other._id },
                ]);
                const ranked = await preview(f.post.id);
                assert.equal(ranked.previewComment.id, f.old.id);
                assert.equal(ranked.previewComment.likesCount, 1);
            },
        );
        await t.test("resolves equal ratings by creation time and then ObjectId", async () => {
            const f = await fixture();
            const same = await commentModel.create({
                post: f.post._id,
                author: owner._id,
                text: "Same time",
                createdAt: f.recent.createdAt,
            });
            await commentLikeModel.create([
                { comment: f.old._id, post: f.post._id, user: owner._id },
                { comment: f.recent._id, post: f.post._id, user: owner._id },
                { comment: same._id, post: f.post._id, user: owner._id },
            ]);
            assert.equal(
                (await preview(f.post.id)).previewComment.id,
                [same.id, f.recent.id].sort().at(-1),
            );
        });
        await t.test(
            "concurrent repeated likes are unique; repeated unlike recomputes the winner",
            async () => {
                const f = await fixture();
                const url = `${f.url}/comments/${f.old._id}/like`;
                const answers = await Promise.all(
                    Array.from({ length: 5 }, () =>
                        request(app)
                            .put(url)
                            .set("Authorization", bearer())
                            .send({ userId: other.id }),
                    ),
                );
                assert.ok(answers.every((answer) => answer.status === 200));
                assert.equal(await commentLikeModel.countDocuments({ comment: f.old._id }), 1);
                assert.equal(
                    await commentLikeModel.countDocuments({ comment: f.old._id, user: owner._id }),
                    1,
                );
                assert.equal((await preview(f.post.id)).previewComment.id, f.old.id);
                assert.equal(
                    (await request(app).put(url).set("Authorization", bearer(otherToken))).body.data
                        .likesCount,
                    2,
                );
                const first = await request(app).delete(url).set("Authorization", bearer());
                assert.equal(first.status, 200);
                assert.equal(first.body.data.likesCount, 1);
                assert.equal(first.body.data.isLiked, false);
                assert.equal(
                    (await request(app).delete(url).set("Authorization", bearer())).body.data
                        .likesCount,
                    1,
                );
                const last = await request(app)
                    .delete(url)
                    .set("Authorization", bearer(otherToken));
                assert.equal(last.status, 200);
                assert.equal(last.body.data.likesCount, 0);
                assert.equal(last.body.data.previewComment.id, f.recent.id);
            },
        );
        await t.test(
            "exposes viewer-specific reaction flags and safe fields in list, preview and targeted read",
            async () => {
                const f = await fixture();
                await commentLikeModel.create({
                    comment: f.old._id,
                    post: f.post._id,
                    user: owner._id,
                });
                const ownerPreview = (await preview(f.post.id)).previewComment;
                const otherPreview = (await preview(f.post.id, otherToken)).previewComment;
                assert.equal(ownerPreview.isLiked, true);
                assert.equal(otherPreview.isLiked, false);
                assert.equal(ownerPreview.author.email, undefined);
                assert.equal(ownerPreview.author.passwordHash, undefined);
                assert.equal(ownerPreview.author.profileImage, undefined);
                const list = await request(app)
                    .get(`${f.url}/comments?limit=1`)
                    .set("Authorization", bearer());
                assert.equal(list.status, 200);
                assert.equal(list.body.data.comments[0].id, f.old.id);
                assert.equal(list.body.data.comments[0].likesCount, 1);
                assert.equal(list.body.data.comments[0].isLiked, true);
                assert.equal(list.body.meta.total, 3);
                const target = await request(app)
                    .get(`${f.url}/comments/${f.old._id}`)
                    .set("Authorization", bearer(otherToken));
                assert.equal(target.status, 200);
                assert.equal(target.body.data.comment.isLiked, false);
                assert.equal(target.body.data.comment.likesCount, 1);
            },
        );
        await t.test("likes replies without allowing them to replace a root preview", async () => {
            const f = await fixture();
            const response = await request(app)
                .put(`${f.url}/comments/${f.reply._id}/like`)
                .set("Authorization", bearer());
            assert.equal(response.status, 200);
            assert.equal(response.body.data.likesCount, 1);
            assert.equal(response.body.data.previewComment.id, f.recent.id);
        });
        await t.test(
            "comment creation and editing return authoritative preview and preserve createdAt",
            async () => {
                const f = await fixture();
                await commentLikeModel.create({
                    comment: f.old._id,
                    post: f.post._id,
                    user: owner._id,
                });
                const edited = await request(app)
                    .patch(`${f.url}/comments/${f.old._id}`)
                    .set("Authorization", bearer())
                    .send({ text: "Edited winner" });
                assert.equal(edited.status, 200);
                assert.equal(edited.body.data.previewComment.text, "Edited winner");
                assert.equal(
                    edited.body.data.previewComment.createdAt,
                    f.old.createdAt.toISOString(),
                );
                const created = await request(app)
                    .post(`${f.url}/comments`)
                    .set("Authorization", bearer())
                    .send({ text: "New but unliked" });
                assert.equal(created.status, 201);
                assert.equal(created.body.data.commentsCount, 4);
                assert.equal(created.body.data.previewComment.id, f.old.id);
            },
        );
        await t.test(
            "deleting a winner cleans its reactions, keeps replies and chooses the next root",
            async () => {
                const f = await fixture();
                await commentLikeModel.create({
                    comment: f.old._id,
                    post: f.post._id,
                    user: owner._id,
                });
                await commentLikeModel.create({
                    comment: f.reply._id,
                    post: f.post._id,
                    user: owner._id,
                });
                const denied = await request(app)
                    .delete(`${f.url}/comments/${f.old._id}`)
                    .set("Authorization", bearer(otherToken));
                assert.equal(denied.status, 403);
                const deleted = await request(app)
                    .delete(`${f.url}/comments/${f.old._id}`)
                    .set("Authorization", bearer());
                assert.equal(deleted.status, 200);
                assert.equal(deleted.body.data.previewComment.id, f.recent.id);
                assert.equal(deleted.body.data.commentsCount, 2);
                assert.equal(await commentLikeModel.countDocuments({ comment: f.old._id }), 0);
                assert.equal(await commentLikeModel.countDocuments({ comment: f.reply._id }), 1);
                assert.ok(await commentModel.exists({ _id: f.reply._id }));
                assert.equal(
                    (
                        await request(app)
                            .put(`${f.url}/comments/${f.old._id}/like`)
                            .set("Authorization", bearer())
                    ).status,
                    404,
                );
            },
        );
        await t.test("post deletion removes only that post's comment reactions", async () => {
            const f = await fixture();
            const otherPost = await fixture();
            await commentLikeModel.create([
                { comment: f.old._id, post: f.post._id, user: owner._id },
                { comment: f.reply._id, post: f.post._id, user: other._id },
                { comment: otherPost.old._id, post: otherPost.post._id, user: owner._id },
            ]);
            const response = await request(app).delete(f.url).set("Authorization", bearer());
            assert.equal(response.status, 200);
            assert.equal(await commentLikeModel.countDocuments({ post: f.post._id }), 0);
            assert.equal(await commentModel.countDocuments({ post: f.post._id }), 0);
            assert.equal(await commentLikeModel.countDocuments({ post: otherPost.post._id }), 1);
        });
    } finally {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
