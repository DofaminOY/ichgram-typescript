import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("axios", () => ({
    default: {
        create: () => ({ request: mocks.request }),
        isAxiosError: (error) => Boolean(error?.isAxiosError),
    },
}));

import { configureSessionRecovery, httpClient } from "../../src/api/httpClient";

describe("httpClient: backward compatible metadata", () => {
    beforeEach(() => {
        mocks.request.mockReset();
        mocks.request.mockResolvedValue({
            data: {
                data: { posts: [{ id: "post-1" }] },
                meta: { limit: 20, total: 1, hasMore: false },
            },
        });
    });

    it("continues returning data only for existing callers", async () => {
        expect(await httpClient("/posts", { method: "GET" }, "jwt")).toEqual({
            posts: [{ id: "post-1" }],
        });
    });

    it("returns data plus meta only for opted-in callers", async () => {
        expect(
            await httpClient("/posts/explore", { method: "GET" }, "jwt", { includeMeta: true }),
        ).toEqual({
            data: { posts: [{ id: "post-1" }] },
            meta: { limit: 20, total: 1, hasMore: false },
        });
        expect(mocks.request.mock.calls[0][0].headers.Authorization).toBe("Bearer jwt");
    });
});

/** Проверяет единственный повтор после отказа authMiddleware, сохраняя метаданные API. */
describe("httpClient: session recovery", () => {
    it("renews expired JWT once and retries with the replacement token", async () => {
        const failure = {
            isAxiosError: true,
            response: { status: 401, data: { error: { code: "INVALID_TOKEN" } } },
        };
        const recover = vi.fn().mockResolvedValue("new-jwt");
        const disconnect = configureSessionRecovery(recover);
        try {
            mocks.request.mockReset();
            mocks.request
                .mockRejectedValueOnce(failure)
                .mockResolvedValueOnce({ data: { data: { ok: true }, meta: { count: 1 } } });
            const result = await httpClient("/posts", { method: "GET" }, "old-jwt", {
                includeMeta: true,
            });
            expect(result).toEqual({ data: { ok: true }, meta: { count: 1 } });
            expect(recover).toHaveBeenCalledWith("old-jwt");
            expect(mocks.request.mock.calls[1][0].headers.Authorization).toBe("Bearer new-jwt");
            mocks.request.mockReset();
            recover.mockClear();
            mocks.request.mockRejectedValue(failure);
            await expect(httpClient("/posts", {}, "old-jwt")).rejects.toMatchObject({
                status: 401,
            });
            expect(recover).toHaveBeenCalledTimes(1);
            expect(mocks.request).toHaveBeenCalledTimes(2);
        } finally {
            disconnect();
        }
    });
});

describe("httpClient: recovery rate limit", () => {
    it("preserves Retry-After from an HTTP 429 response", async () => {
        mocks.request.mockReset();
        mocks.request.mockRejectedValue({
            isAxiosError: true,
            response: {
                status: 429,
                headers: { "retry-after": "120" },
                data: { error: { code: "RATE_LIMITED", message: "Too many requests" } },
            },
        });
        await expect(httpClient("/auth/forgot-password", { method: "POST" })).rejects.toMatchObject(
            {
                status: 429,
                code: "RATE_LIMITED",
                retryAfterSeconds: 120,
            },
        );
    });
});
