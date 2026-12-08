import test from "node:test";
import assert from "node:assert/strict";
import type { Request } from "express";
import { notifyNotificationsChanged } from "../src/sockets/notificationEvents.js";

test("notification invalidation reaches only the recipient room", () => {
    const calls: string[] = [];
    const io = {
        to(room: string) {
            calls.push(room);
            return { emit: (event: string) => calls.push(event) };
        },
    };
    const req = { app: { get: () => io } } as unknown as Request;
    notifyNotificationsChanged(req, "recipient");
    assert.deepEqual(calls, ["user:recipient", "notificationsChanged"]);
    const noSocket = { app: { get: () => undefined } } as unknown as Request;
    assert.doesNotThrow(() => notifyNotificationsChanged(noSocket, "recipient"));
});
