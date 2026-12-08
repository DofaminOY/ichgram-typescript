import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";

/** Проверяет контракт ответа API без подключения к базе данных. */
test("health endpoint uses the agreed success envelope", async () => {
    const response = await request(createApp()).get("/api/health");

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { data: { status: "ok" } });
});

/** Проверяет, что /me без токена не раскрывает данные пользователя. */
test("auth me requires a bearer token", async () => {
    const response = await request(createApp()).get("/api/auth/me");

    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, "UNAUTHORIZED");
});

/** Проверяет ответ 404 для неизвестного API-маршрута. */
test("unknown API path returns 404 envelope", async () => {
    const response = await request(createApp()).get("/api/nope");

    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
});
