import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { userModel } from "../src/models/userModel.js";
import { validateProfileUpdate } from "../src/validators/userValidators.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";

const DAY = 24 * 60 * 60 * 1000;

test("full name validation accepts Unicode and rejects private timestamps", () => {
    assert.deepEqual(validateProfileUpdate({ fullName: "  Нове ім’я  " }), {
        valid: true,
        data: { fullName: "Нове ім’я" },
    });
    for (const fullName of [" ", "x".repeat(81), null, 123, ["Name"]]) {
        assert.equal(validateProfileUpdate({ fullName }).valid, false);
    }
    for (const field of ["fullNameChangedAt", "fullNameChangeAvailableAt"]) {
        assert.equal(validateProfileUpdate({ fullName: "Name", [field]: null }).valid, false);
    }
});

test(
    "full name cooldown is atomic, private and backward compatible",
    { timeout: 30000 },
    async (t) => {
        // Используем только отдельную временную базу, как в остальных интеграционных тестах.
        const databaseName = `ichgram_name_${randomUUID().replaceAll("-", "")}`;
        const uri = `mongodb://127.0.0.1:27017/${databaseName}`;
        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "full-name-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
        try {
            await userModel.init();
            const passwordHash = await bcrypt.hash("TestPassword123!", 4);
            const owner = await userModel.create({
                username: "name_owner",
                email: "name-owner@example.com",
                fullName: "Original",
                passwordHash,
            });
            const other = await userModel.create({
                username: "name_other",
                email: "name-other@example.com",
                fullName: "Other",
                passwordHash,
            });
            const id = owner._id.toString();
            const token = await testAccessToken(id);
            const otherToken = await testAccessToken(other._id.toString());
            const app = createApp();
            const patch = () =>
                request(app).patch("/api/users/me").set("Authorization", `Bearer ${token}`);
            const ownProfile = () =>
                request(app).get(`/api/users/${id}`).set("Authorization", `Bearer ${token}`);
            const read = () => userModel.findById(id).select("+fullNameChangedAt").orFail();
            let firstDate = "";

            await t.test(
                "legacy account can change immediately and public profiles hide the date",
                async () => {
                    assert.equal((await read()).fullNameChangedAt, undefined);
                    assert.equal(
                        (await ownProfile()).body.data.user.fullNameChangeAvailableAt,
                        null,
                    );
                    const first = await patch().field("fullName", "  First name  ");
                    assert.equal(first.status, 200);
                    assert.equal(first.body.data.user.fullName, "First name");
                    firstDate = first.body.data.user.fullNameChangeAvailableAt;
                    const changedAt = (await read()).fullNameChangedAt;
                    assert.ok(changedAt);
                    assert.equal(Date.parse(firstDate) - changedAt.getTime(), 15 * DAY);
                    assert.equal(first.body.data.user.fullNameChangedAt, undefined);
                    assert.equal(
                        (await ownProfile()).body.data.user.fullNameChangeAvailableAt,
                        firstDate,
                    );
                    const publicProfile = await request(app).get(`/api/users/${id}`);
                    const otherProfile = await request(app)
                        .get(`/api/users/${id}`)
                        .set("Authorization", `Bearer ${otherToken}`);
                    for (const response of [publicProfile, otherProfile]) {
                        assert.equal(response.status, 200);
                        assert.equal(response.body.data.user.fullNameChangeAvailableAt, undefined);
                        assert.equal(response.body.data.user.fullNameChangedAt, undefined);
                    }
                },
            );

            await t.test(
                "locked name cannot change through JSON or multipart; other changes are not partially applied",
                async () => {
                    const rejected = await patch().send({
                        fullName: "Blocked",
                        bio: "Must not save",
                    });
                    assert.equal(rejected.status, 409);
                    assert.equal(rejected.body.error.code, "FULL_NAME_CHANGE_COOLDOWN");
                    assert.ok(rejected.body.error.fields.fullName);
                    const multipart = await patch()
                        .field("fullName", "Blocked again")
                        .field("website", "https://example.com");
                    assert.equal(multipart.status, 409);
                    assert.equal((await read()).fullName, "First name");
                    assert.equal((await read()).bio, "");
                    assert.equal((await read()).website, null);
                },
            );

            await t.test("unchanged names and other fields do not reset the cooldown", async () => {
                const unchanged = await patch().send({ fullName: " First name " });
                assert.equal(unchanged.status, 200);
                assert.equal(unchanged.body.data.user.fullNameChangeAvailableAt, firstDate);
                const otherFields = await patch().send({
                    username: "name_owner_new",
                    bio: "Saved",
                    website: "https://example.com",
                });
                assert.equal(otherFields.status, 200);
                assert.equal(otherFields.body.data.user.fullNameChangeAvailableAt, firstDate);
                assert.equal((await read()).bio, "Saved");
                const tampered = await patch().send({
                    fullName: "Blocked",
                    fullNameChangedAt: null,
                });
                assert.equal(tampered.status, 400);
                assert.equal(
                    (await ownProfile()).body.data.user.fullNameChangeAvailableAt,
                    firstDate,
                );
            });

            await t.test("avatar removal remains available without changing the name", async () => {
                const previousImage = "data:image/png;base64,AA==";
                await userModel.updateOne({ _id: id }, { $set: { profileImage: previousImage } });
                const blocked = await patch().send({
                    fullName: "Blocked",
                    remove_profile_image: true,
                });
                assert.equal(blocked.status, 409);
                assert.equal((await read()).profileImage, previousImage);
                const removed = await patch().send({ remove_profile_image: true });
                assert.equal(removed.status, 200);
                assert.equal(removed.body.data.user.profileImage, null);
                assert.equal(removed.body.data.user.fullNameChangeAvailableAt, firstDate);
            });

            await t.test("a failed update does not consume an available name change", async () => {
                const expired = new Date(Date.now() - 15 * DAY - 1000);
                await userModel.updateOne({ _id: id }, { $set: { fullNameChangedAt: expired } });
                const duplicate = await patch().send({
                    fullName: "Not saved",
                    username: other.username,
                });
                assert.equal(duplicate.status, 409);
                assert.equal(duplicate.body.error.code, "USER_ALREADY_EXISTS");
                assert.equal((await read()).fullName, "First name");
                assert.equal((await read()).fullNameChangedAt?.getTime(), expired.getTime());
            });

            await t.test(
                "before the 15-day boundary a name remains locked; after it only one concurrent change succeeds",
                async () => {
                    await userModel.updateOne(
                        { _id: id },
                        { $set: { fullNameChangedAt: new Date(Date.now() - 15 * DAY + 60000) } },
                    );
                    assert.equal((await patch().send({ fullName: "Too early" })).status, 409);
                    await userModel.updateOne(
                        { _id: id },
                        { $set: { fullNameChangedAt: new Date(Date.now() - 15 * DAY - 1000) } },
                    );
                    const results = await Promise.all([
                        patch().send({ fullName: "Concurrent A" }),
                        patch().send({ fullName: "Concurrent B" }),
                    ]);
                    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
                    const success = results.find((result) => result.status === 200)!;
                    const denied = results.find((result) => result.status === 409)!;
                    assert.equal(denied.body.error.code, "FULL_NAME_CHANGE_COOLDOWN");
                    assert.equal((await read()).fullName, success.body.data.user.fullName);
                    assert.equal(
                        (await ownProfile()).body.data.user.fullNameChangeAvailableAt,
                        success.body.data.user.fullNameChangeAvailableAt,
                    );
                    assert.equal((await userModel.findById(other._id))?.fullName, "Other");
                },
            );
        } finally {
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
