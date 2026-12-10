import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";

/** Р—Р°РїСЂРѕСЃС‹ СЃ РЅРµРІР°Р»РёРґРЅС‹РјРё РґР°РЅРЅС‹РјРё РїСЂРѕРІРµСЂСЏСЋС‚ middleware Р±РµР· MongoDB Рё SMTP. */
test("recovery behind two trusted proxies limits the actual client IP", async () => {
    const app = createApp("http://localhost:5173", 2);
    const send = (forwardedFor: string) =>
        request(app)
            .post("/api/auth/forgot-password")
            .set("Origin", "http://localhost:5173")
            .set("X-Forwarded-For", forwardedFor)
            .send({});

    for (let i = 0; i < 8; i++) {
        assert.equal((await send("203.0.113.10, 172.18.0.1")).status, 400);
    }
    // Р›РµРІС‹Р№ РїРѕРґРґРµР»СЊРЅС‹Р№ Р°РґСЂРµСЃ РЅРµ РјРµРЅСЏРµС‚ РєР»СЋС‡ Р»РёРјРёС‚Р° РїСЂРё РґРІСѓС… РґРѕРІРµСЂРµРЅРЅС‹С… РїРµСЂРµС…РѕРґР°С….
    const limited = await send("192.0.2.99, 203.0.113.10, 172.18.0.1");
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, "RATE_LIMITED");
    assert.ok(Number(limited.headers["retry-after"]) > 0);
    assert.match(limited.headers["access-control-expose-headers"] ?? "", /Retry-After/i);
    assert.equal((await send("203.0.113.11, 172.18.0.1")).status, 400);
});

test("direct development does not trust a client-supplied forwarding header", async () => {
    const app = createApp();
    assert.equal(app.get("trust proxy"), false);
    for (let i = 0; i < 8; i++) {
        assert.equal(
            (
                await request(app)
                    .post("/api/auth/forgot-password")
                    .set("X-Forwarded-For", `192.0.2.${i + 1}`)
                    .send({})
            ).status,
            400,
        );
    }
    assert.equal(
        (
            await request(app)
                .post("/api/auth/forgot-password")
                .set("X-Forwarded-For", "192.0.2.99")
                .send({})
        ).status,
        429,
    );
});
