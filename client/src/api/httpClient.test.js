import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("axios", () => ({
    default: {
        create: () => ({ request: mocks.request }),
        isAxiosError: () => false,
    },
}));

import { httpClient } from "./httpClient";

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
        expect(await httpClient("/posts", { method: "GET" }, "jwt"))
            .toEqual({ posts: [{ id: "post-1" }] });
    });

    it("returns data plus meta only for opted-in callers", async () => {
        expect(await httpClient("/posts/explore", { method: "GET" }, "jwt", { includeMeta: true }))
            .toEqual({
                data: { posts: [{ id: "post-1" }] },
                meta: { limit: 20, total: 1, hasMore: false },
            });
        expect(mocks.request.mock.calls[0][0].headers.Authorization).toBe("Bearer jwt");
    });
});
