import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../app.js";

/** Проверяет контракт ответа API без подключения к базе данных. */
test("health endpoint uses the agreed success envelope", async () => {
    const response = await request(createApp()).get("/api/health");
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { data: { status: "ok" } });
});
/** Проверяет контракт ответа API без подключения к базе данных. */
test("unimplemented auth has no fake success", async () => {
    const response = await request(createApp()).post("/api/auth/login").send({ identifier: "demo", password: "demo" });
    assert.equal(response.status, 501);
    assert.equal(response.body.error.code, "NOT_IMPLEMENTED");
});
/** Проверяет контракт ответа API без подключения к базе данных. */
test("unknown API path returns 404 envelope", async () => {
    const response = await request(createApp()).get("/api/nope");
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
});
