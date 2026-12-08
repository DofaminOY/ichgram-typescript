import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { storyModel, STORY_LIFETIME_MS } from "../src/models/storyModel.js";
import { userModel } from "../src/models/userModel.js";
import { followModel } from "../src/models/followModel.js";

const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=",
    "base64",
);

/** Проверяет авторизацию независимо от подключения MongoDB. */
test("stories require a session", async () => {
    const app = createApp();

    assert.equal((await request(app).get("/api/stories")).status, 401);
    assert.equal((await request(app).post("/api/stories")).status, 401);
});

/** Проверяет TTL, выдачу активных историй и независимые просмотры аккаунтов. */
test(
    "stories expire, preserve per-account views and enforce ownership",
    { timeout: 25000 },
    async () => {
        const uri = `mongodb://127.0.0.1:27017/ichgram_stories_${randomUUID().replaceAll("-", "")}`;

        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "stories-test-secret-not-for-production";

        await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 5000,
        });

        try {
            await Promise.all([userModel.init(), followModel.init(), storyModel.createIndexes()]);

            const createUser = (name: string) =>
                userModel.create({
                    email: `${name}@example.com`,
                    username: name,
                    fullName: name,
                    passwordHash: "test-only",
                });

            const [owner, visitor, stranger] = await Promise.all([
                createUser("owner"),
                createUser("visitor"),
                createUser("stranger"),
            ]);

            // Создаём токены с сохранением строгой типизации кортежа.
            const [ownerToken, visitorToken, strangerToken] = await Promise.all([
                testAccessToken(String(owner._id)),
                testAccessToken(String(visitor._id)),
                testAccessToken(String(stranger._id)),
            ]);

            const app = createApp();

            const auth = (token: string) => `Bearer ${token}`;

            const list = (token: string) =>
                request(app)
                    .get("/api/stories")
                    .query({ authorId: String(owner._id) })
                    .set("Authorization", auth(token));

            const created = await request(app)
                .post("/api/stories")
                .set("Authorization", auth(ownerToken))
                .attach("image", png, {
                    filename: "story.png",
                    contentType: "image/png",
                });

            assert.equal(created.status, 201);

            const storyId = created.body.data.story.id;

            const record = await storyModel.findById(storyId).select("+image +viewers");

            assert.ok(record);

            assert.ok(record.image.startsWith("data:image/png;base64,"));

            assert.ok(
                Math.abs(
                    record.expiresAt.getTime() - record.createdAt.getTime() - STORY_LIFETIME_MS,
                ) < 1000,
            );

            const indexes = await storyModel.collection.indexes();

            assert.ok(
                indexes.some(
                    (index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0,
                ),
            );

            const first = await list(visitorToken);

            assert.equal(first.status, 200);
            assert.equal(first.body.data.groups[0].stories[0].viewed, false);
            assert.equal(first.body.data.groups[0].stories[0].image, undefined);

            assert.equal(
                (await request(app).get("/api/stories").set("Authorization", auth(visitorToken)))
                    .body.data.groups.length,
                0,
            );

            await followModel.create({
                follower: visitor._id,
                following: owner._id,
            });

            assert.equal(
                (await request(app).get("/api/stories").set("Authorization", auth(visitorToken)))
                    .body.data.groups.length,
                1,
            );

            const get = await request(app)
                .get(`/api/stories/${storyId}`)
                .set("Authorization", auth(visitorToken));

            assert.equal(get.status, 200);
            assert.equal(get.headers["cache-control"], "no-store");

            for (let i = 0; i < 2; i++)
                assert.equal(
                    (
                        await request(app)
                            .put(`/api/stories/${storyId}/view`)
                            .set("Authorization", auth(visitorToken))
                    ).status,
                    200,
                );

            assert.equal((await list(visitorToken)).body.data.groups[0].stories[0].viewed, true);

            assert.equal((await list(strangerToken)).body.data.groups[0].stories[0].viewed, false);

            assert.equal(
                (await storyModel.findById(storyId).select("+viewers"))?.viewers.length,
                1,
            );

            assert.equal(
                (
                    await request(app)
                        .delete(`/api/stories/${storyId}`)
                        .set("Authorization", auth(visitorToken))
                ).status,
                404,
            );

            const second = await request(app)
                .post("/api/stories")
                .set("Authorization", auth(ownerToken))
                .attach("image", png, {
                    filename: "story.png",
                    contentType: "image/png",
                });

            assert.equal(second.status, 201);

            assert.equal(
                (await list(visitorToken)).body.data.groups[0].stories.some(
                    (story: { viewed: boolean }) => !story.viewed,
                ),
                true,
            );

            assert.equal(
                (
                    await request(app)
                        .delete(`/api/stories/${second.body.data.story.id}`)
                        .set("Authorization", auth(ownerToken))
                ).status,
                200,
            );

            assert.equal(
                await storyModel.exists({
                    _id: second.body.data.story.id,
                }),
                null,
            );

            const invalid = await request(app)
                .post("/api/stories")
                .set("Authorization", auth(ownerToken))
                .attach("image", Buffer.from("not an image"), {
                    filename: "fake.png",
                    contentType: "image/png",
                });

            assert.equal(invalid.status, 415);

            // Не ждём фоновый TTL: доказываем, что API скрывает истёкший документ немедленно.
            await storyModel.updateOne(
                { _id: storyId },
                { expiresAt: new Date(Date.now() - 1000) },
            );

            assert.equal((await list(visitorToken)).body.data.groups.length, 0);

            assert.equal(
                (
                    await request(app)
                        .get(`/api/stories/${storyId}`)
                        .set("Authorization", auth(visitorToken))
                ).status,
                404,
            );

            assert.equal(
                (
                    await request(app)
                        .put(`/api/stories/${storyId}/view`)
                        .set("Authorization", auth(visitorToken))
                ).status,
                404,
            );
        } finally {
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
