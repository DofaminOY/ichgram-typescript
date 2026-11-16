import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { userModel } from "../models/userModel.js";
import { validateRegistrationData } from "../validators/authValidators.js";

/** Проверяет нормализацию email/username и сохранение пароля без изменений. */
test("registration validator normalizes fields without trimming password", () => {
    const result = validateRegistrationData({
        email: "  USER@Example.COM  ",
        username: "  Demo.User  ",
        fullName: "  Test User  ",
        password: " pass word ",
    });

    assert.equal(result.valid, true);
    if (!result.valid) return;

    assert.equal(result.data.email, "user@example.com");
    assert.equal(result.data.username, "demo.user");
    assert.equal(result.data.fullName, "Test User");
    assert.equal(result.data.password, " pass word ");
});

/** Не допускает длинный пароль, который bcrypt молча обрезал бы после 72 байт. */
test("registration validator checks UTF-8 password byte length", () => {
    const result = validateRegistrationData({
        email: "user@example.com",
        username: "student",
        fullName: "Test User",
        password: "ї".repeat(37),
    });

    assert.equal(result.valid, false);
    if (result.valid) return;
    assert.ok(result.fields.password);
});

/** Отклоняет некорректные запросы до обращения к базе данных. */
test("registration endpoint responds with validation errors", async () => {
    const response = await request(createApp()).post("/api/auth/register").send({
        email: "bad-email",
        username: "a",
        fullName: "",
        password: "short",
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "VALIDATION_ERROR");
    assert.deepEqual(Object.keys(response.body.error.fields).sort(), [
        "email",
        "fullName",
        "password",
        "username",
    ]);
});

/** Проверяет реальную регистрацию в отдельной временной базе MongoDB. */
test("registration stores a hashed password, issues JWT and prevents duplicates", { timeout: 20000 }, async () => {
    const testDatabaseName = `ichgram_auth_test_${randomUUID().replaceAll("-", "")}`;
    const testUri = `mongodb://127.0.0.1:27017/${testDatabaseName}`;

    const testJwtSecret = "local-test-only-jwt-secret-not-for-production";
    process.env.MONGO_URL = testUri;
    process.env.JWT_SECRET = testJwtSecret;
    process.env.JWT_EXPIRES_IN = "1d";

    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 5000 });

    try {
        await userModel.init();
        const app = createApp();
        const registration = {
            email: "  Test@Example.COM  ",
            username: " Test_User ",
            fullName: " Test User ",
            password: "A strong password 123",
        };

        const response = await request(app).post("/api/auth/register").send(registration);

        assert.equal(response.status, 201);
        assert.equal(response.body.data.user.email, undefined);
        assert.equal(response.body.data.user.passwordHash, undefined);
        assert.equal(response.body.data.user.username, "test_user");
        assert.equal(response.body.data.user.fullName, "Test User");
        assert.equal(typeof response.body.data.token, "string");

        const token = jwt.verify(
            response.body.data.token,
            testJwtSecret,
        ) as jwt.JwtPayload;
        assert.equal(token.sub, response.body.data.user.id);

        const savedUser = await userModel
            .findOne({ email: "test@example.com" })
            .select("+passwordHash");
        assert.ok(savedUser);
        assert.notEqual(savedUser.passwordHash, registration.password);
        assert.equal(await bcrypt.compare(registration.password, savedUser.passwordHash), true);

        const duplicatedEmail = await request(app).post("/api/auth/register").send({
            ...registration,
            username: "another_user",
        });
        assert.equal(duplicatedEmail.status, 409);
        assert.equal(duplicatedEmail.body.error.fields.email, "Already in use");

        const duplicatedUsername = await request(app).post("/api/auth/register").send({
            ...registration,
            email: "another@example.com",
        });
        assert.equal(duplicatedUsername.status, 409);
        assert.equal(duplicatedUsername.body.error.fields.username, "Already in use");
    } finally {
        // Удаляем только созданную для этого теста базу, а не пользовательские данные.
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
