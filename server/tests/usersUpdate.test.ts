import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { testAccessToken } from "./helpers/sessionTestHelper.js";
import { userModel } from "../src/models/userModel.js";
import { validateProfileUpdate } from "../src/validators/userValidators.js";

/** Проверяет ограничения редактируемых полей. */
test("profile update validator rejects forbidden and invalid fields", () => {
    const invalid = validateProfileUpdate({
        username: "x",
        bio: "x".repeat(151),
        website: "javascript:alert(1)",
        email: "attacker@example.com",
    });

    assert.equal(invalid.valid, false);
    if (invalid.valid) return;

    assert.ok(invalid.fields.username);
    assert.ok(invalid.fields.bio);
    assert.ok(invalid.fields.website);
    assert.ok(invalid.fields.body);

    const valid = validateProfileUpdate({
        username: "  NEW.Name  ",
        fullName: "  Demo User  ",
        bio: "  Hello  ",
        website: "",
    });

    assert.equal(valid.valid, true);
    if (!valid.valid) return;

    assert.deepEqual(valid.data, {
        username: "new.name",
        fullName: "Demo User",
        bio: "Hello",
        website: null,
    });
});

test("profile validator accepts only an explicit avatar removal flag", () => {
    assert.deepEqual(validateProfileUpdate({ remove_profile_image: "true" }), {
        valid: true,
        data: {},
        removeProfileImage: true,
    });
    assert.deepEqual(validateProfileUpdate({ remove_profile_image: true }), {
        valid: true,
        data: {},
        removeProfileImage: true,
    });
    for (const value of [false, "false", "", 1, null, ["true", "true"], {}]) {
        assert.equal(validateProfileUpdate({ remove_profile_image: value }).valid, false);
    }
    assert.equal(validateProfileUpdate({ profileImage: null }).valid, false);
    assert.equal(validateProfileUpdate({ remove_profile_image: true, _id: "other" }).valid, false);
});

/** Запрещает редактирование без авторизации. */
test("PATCH /users/me requires authorization", async () => {
    const response = await request(createApp())
        .patch("/api/users/me")
        .send({ fullName: "Changed" });

    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, "UNAUTHORIZED");
});

/** Проверяет изменение своего профиля и защиту чужих данных. */
test(
    "PATCH /users/me updates the owner only and rejects duplicates",
    { timeout: 20000 },
    async () => {
        const databaseName = `ichgram_user_edit_${randomUUID().replaceAll("-", "")}`;
        const uri = `mongodb://127.0.0.1:27017/${databaseName}`;

        process.env.MONGO_URL = uri;
        process.env.JWT_SECRET = "user-edit-test-secret-not-for-production";
        process.env.JWT_EXPIRES_IN = "1d";

        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

        try {
            await userModel.init();

            const passwordHash = await bcrypt.hash("TestPassword123!", 4);

            const owner = await userModel.create({
                email: "owner@example.com",
                username: "owner_user",
                fullName: "Owner",
                passwordHash,
            });

            const other = await userModel.create({
                email: "other@example.com",
                username: "other_user",
                fullName: "Other",
                passwordHash,
            });

            const token = await testAccessToken(owner._id.toString());
            const app = createApp();

            const success = await request(app)
                .patch("/api/users/me")
                .set("Authorization", `Bearer ${token}`)
                .send({
                    username: " New.Owner ",
                    fullName: " New Name ",
                    bio: " About me ",
                    website: "https://example.com",
                });

            assert.equal(success.status, 200);
            assert.equal(success.body.data.user.id, owner._id.toString());
            assert.equal(success.body.data.user.username, "new.owner");
            assert.equal(success.body.data.user.fullName, "New Name");
            assert.equal(success.body.data.user.bio, "About me");
            assert.equal(success.body.data.user.website, "https://example.com");
            assert.equal(success.body.data.user.email, undefined);
            assert.equal(success.body.data.user.passwordHash, undefined);

            const forbidden = await request(app)
                .patch("/api/users/me")
                .set("Authorization", `Bearer ${token}`)
                .send({
                    email: "hijacked@example.com",
                    passwordHash: "fake",
                    _id: other._id.toString(),
                });

            assert.equal(forbidden.status, 400);

            const duplicate = await request(app)
                .patch("/api/users/me")
                .set("Authorization", `Bearer ${token}`)
                .send({ username: "OTHER_USER" });

            assert.equal(duplicate.status, 409);
            assert.equal(duplicate.body.error.fields.username, "Already in use");

            const savedOwner = await userModel.findById(owner._id).select("+email +passwordHash");

            const savedOther = await userModel.findById(other._id);

            assert.equal(savedOwner?.email, "owner@example.com");
            assert.equal(savedOwner?.passwordHash, passwordHash);
            assert.equal(savedOther?.fullName, "Other");
            assert.equal(savedOther?.username, "other_user");

            await userModel.findByIdAndDelete(owner._id);

            const missing = await request(app)
                .patch("/api/users/me")
                .set("Authorization", `Bearer ${token}`)
                .send({ bio: "Updated" });

            assert.equal(missing.status, 401);
        } finally {
            // Удаляем только временную базу теста.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
