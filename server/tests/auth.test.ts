import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../src/app.js";
import { userModel } from "../src/models/userModel.js";
import { validateLoginData, validateRegistrationData } from "../src/validators/authValidators.js";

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
test(
    "registration stores a hashed password, issues JWT and prevents duplicates",
    { timeout: 20000 },
    async () => {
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

            const token = jwt.verify(response.body.data.token, testJwtSecret) as jwt.JwtPayload;
            assert.equal(token.sub, response.body.data.user.id);

            const savedUser = await userModel
                .findOne({ email: "test@example.com" })
                .select("+passwordHash");

            assert.ok(savedUser);
            assert.notEqual(savedUser.passwordHash, registration.password);
            assert.equal(await bcrypt.compare(registration.password, savedUser.passwordHash), true);

            const duplicatedEmail = await request(app)
                .post("/api/auth/register")
                .send({
                    ...registration,
                    username: "another_user",
                });
            assert.equal(duplicatedEmail.status, 409);
            assert.equal(duplicatedEmail.body.error.fields.email, "Already in use");

            const duplicatedUsername = await request(app)
                .post("/api/auth/register")
                .send({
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
    },
);

/** Проверяет вход с нормализацией email/username и исходным паролем. */
test("login validator normalizes identifier and keeps password unchanged", () => {
    const result = validateLoginData({
        identifier: "  USER@Example.COM ",
        password: " Pass word! ",
    });

    assert.equal(result.valid, true);
    if (!result.valid) return;

    assert.equal(result.data.identifier, "user@example.com");
    assert.equal(result.data.password, " Pass word! ");
});

/** Проверяет ошибки ввода, не обращаясь к MongoDB. */
test("login rejects missing or invalid fields", async () => {
    const response = await request(createApp()).post("/api/auth/login").send({
        identifier: " ",
        password: "",
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "VALIDATION_ERROR");
    assert.ok(response.body.error.fields.identifier);
    assert.ok(response.body.error.fields.password);
});

/** Проверяет вход по email/username, JWT, неправильные данные и отсутствие утечек. */
test(
    "login authenticates by email or username without disclosing credentials",
    { timeout: 20000 },
    async () => {
        const testDatabaseName = `ichgram_login_test_${randomUUID().replaceAll("-", "")}`;
        const testUri = `mongodb://127.0.0.1:27017/${testDatabaseName}`;
        const testJwtSecret = "local-login-test-only-secret-not-for-production";

        process.env.MONGO_URL = testUri;
        process.env.JWT_SECRET = testJwtSecret;
        process.env.JWT_EXPIRES_IN = "1d";

        await mongoose.connect(testUri, { serverSelectionTimeoutMS: 5000 });

        try {
            await userModel.init();
            const app = createApp();
            const password = "Correct password 123!";

            const user = await userModel.create({
                email: "login@example.com",
                username: "login_user",
                fullName: "Login User",
                passwordHash: await bcrypt.hash(password, 12),
            });

            const emailLogin = await request(app).post("/api/auth/login").send({
                identifier: "  LOGIN@EXAMPLE.COM  ",
                password,
            });

            assert.equal(emailLogin.status, 200);
            assert.equal(emailLogin.body.data.user.id, user._id.toString());
            assert.equal(emailLogin.body.data.user.passwordHash, undefined);
            assert.equal(emailLogin.body.data.user.email, undefined);

            const emailToken = jwt.verify(
                emailLogin.body.data.token,
                testJwtSecret,
            ) as jwt.JwtPayload;
            assert.equal(emailToken.sub, user._id.toString());

            const usernameLogin = await request(app).post("/api/auth/login").send({
                identifier: "  LOGIN_USER ",
                password,
            });

            assert.equal(usernameLogin.status, 200);
            assert.equal(usernameLogin.body.data.user.username, "login_user");

            const wrongPassword = await request(app).post("/api/auth/login").send({
                identifier: "login@example.com",
                password: "Incorrect password",
            });

            const unknownUser = await request(app).post("/api/auth/login").send({
                identifier: "unknown@example.com",
                password,
            });

            assert.equal(wrongPassword.status, 401);
            assert.equal(unknownUser.status, 401);
            assert.deepEqual(unknownUser.body, wrongPassword.body);
            assert.equal(unknownUser.body.error.code, "INVALID_CREDENTIALS");
        } finally {
            // Удаляем исключительно временную базу текущего теста.
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    },
);
