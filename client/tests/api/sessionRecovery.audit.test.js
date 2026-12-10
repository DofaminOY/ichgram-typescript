import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ request: vi.fn(), creationOptions: [] }));
vi.mock("axios", () => ({
    default: {
        create: (options) => {
            // Параметры создания сохраняются независимо от очистки истории mock-вызовов.
            mocks.creationOptions.push(options);
            return { request: mocks.request };
        },
        isAxiosError: (error) => Boolean(error?.isAxiosError),
    },
}));
import { configureSessionRecovery, httpClient } from "../../src/api/httpClient";
import { authApi } from "../../src/api/authApi";

const failure = (status, code) => ({
    isAxiosError: true,
    response: { status, data: { error: { code } } },
});
const invalid = failure(401, "INVALID_TOKEN");
const success = { data: { data: { ok: true } } };
let recover, disconnect;
beforeEach(() => {
    mocks.request.mockReset();
    recover = vi.fn().mockResolvedValue("renewed-token");
    disconnect = configureSessionRecovery(recover);
});
afterEach(() => disconnect());

describe("httpClient: границы автоматического повтора", () => {
    it.each([
        [401, "INVALID_CREDENTIALS"],
        [401, "UNAUTHORIZED"],
        [403, "FORBIDDEN"],
        [429, "RATE_LIMITED"],
        [500, "INTERNAL_ERROR"],
    ])("does not refresh or replay on HTTP %i / %s", async (status, code) => {
        mocks.request.mockRejectedValueOnce(failure(status, code));
        await expect(httpClient("/posts", { method: "POST" }, "old-token")).rejects.toMatchObject({
            status,
            code,
        });
        expect(recover).not.toHaveBeenCalled();
        expect(mocks.request).toHaveBeenCalledTimes(1);
    });
    it("does not replay a network failure", async () => {
        mocks.request.mockRejectedValueOnce({ isAxiosError: true });
        await expect(httpClient("/posts", { method: "POST" }, "old-token")).rejects.toMatchObject({
            status: 0,
        });
        expect(recover).not.toHaveBeenCalled();
        expect(mocks.request).toHaveBeenCalledTimes(1);
    });
    it("does not attempt recovery for anonymous requests", async () => {
        mocks.request.mockRejectedValueOnce(invalid);
        await expect(httpClient("/posts")).rejects.toMatchObject({ status: 401 });
        expect(recover).not.toHaveBeenCalled();
    });
    it("honors explicitly disabled retry", async () => {
        mocks.request.mockRejectedValueOnce(invalid);
        await expect(httpClient("/posts", {}, "old-token", { retry: false })).rejects.toMatchObject(
            { status: 401 },
        );
        expect(recover).not.toHaveBeenCalled();
    });
    it.each([null, "old-token"])(
        "does not replay when recovery returns %s",
        async (replacement) => {
            recover.mockResolvedValueOnce(replacement);
            mocks.request.mockRejectedValueOnce(invalid);
            await expect(httpClient("/posts", {}, "old-token")).rejects.toMatchObject({
                status: 401,
            });
            expect(mocks.request).toHaveBeenCalledTimes(1);
        },
    );
    it("retains method, payload, headers and cancellation signal when retrying", async () => {
        const controller = new AbortController();
        const options = {
            method: "POST",
            data: { text: "message", clientMessageId: "stable-id" },
            headers: { "X-Test": "value" },
            signal: controller.signal,
        };
        mocks.request.mockRejectedValueOnce(invalid).mockResolvedValueOnce(success);
        await httpClient("/messages", options, "old-token");
        expect(mocks.request.mock.calls[1][0]).toEqual({
            url: "/messages",
            ...options,
            headers: { ...options.headers, Authorization: "Bearer renewed-token" },
        });
    });
    it("does not let cleanup of an old recovery handler remove a newer handler", async () => {
        const next = vi.fn().mockResolvedValue("next-token");
        const cleanup = configureSessionRecovery(next);
        try {
            disconnect();
            mocks.request.mockRejectedValueOnce(invalid).mockResolvedValueOnce(success);
            await httpClient("/posts", {}, "old-token");
            expect(next).toHaveBeenCalledTimes(1);
            expect(recover).not.toHaveBeenCalled();
        } finally {
            cleanup();
        }
    });
});

describe("authApi: контракт cookie-сессии", () => {
    it("configures credentials for the HTTP client", () => {
        expect(mocks.creationOptions).toContainEqual(
            expect.objectContaining({ withCredentials: true }),
        );
    });
    it("sends refresh with CSRF header, explicit activity and bounded timeout", async () => {
        mocks.request.mockResolvedValueOnce(success);
        await authApi.refresh("old-token", true, "sid");
        expect(mocks.request).toHaveBeenCalledWith({
            url: "/auth/refresh",
            method: "POST",
            data: { active: true, sessionId: "sid" },
            timeout: 10000,
            headers: { "X-Session-Request": "1", Authorization: "Bearer old-token" },
        });
    });
    it("restores a cookie session without sending an empty Bearer header", async () => {
        mocks.request.mockResolvedValueOnce(success);
        await authApi.refresh(null);
        expect(mocks.request.mock.calls[0][0]).toMatchObject({
            data: { active: false, sessionId: null },
            headers: { "X-Session-Request": "1" },
        });
        expect(mocks.request.mock.calls[0][0].headers.Authorization).toBeUndefined();
    });
    it("does not recursively recover an auth endpoint after INVALID_TOKEN", async () => {
        mocks.request.mockRejectedValueOnce(invalid);
        await expect(authApi.getMe("old-token")).rejects.toMatchObject({ status: 401 });
        expect(recover).not.toHaveBeenCalled();
        expect(mocks.request).toHaveBeenCalledTimes(1);
    });
    it("sends logout with CSRF header and without a Bearer token", async () => {
        mocks.request.mockResolvedValueOnce(success);
        await authApi.logout();
        expect(mocks.request).toHaveBeenCalledWith({
            url: "/auth/logout",
            method: "POST",
            timeout: 10000,
            headers: { "X-Session-Request": "1" },
        });
    });
});
