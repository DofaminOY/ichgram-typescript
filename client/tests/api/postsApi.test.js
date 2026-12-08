import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/api/httpClient", () => ({ httpClient: vi.fn() }));

import { httpClient } from "../../src/api/httpClient";
import { postsApi } from "../../src/api/postsApi";

describe("postsApi.getExplore", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        httpClient.mockResolvedValue({ data: { posts: [] }, meta: { hasMore: false } });
    });

    it("requests server metadata and serializes excluded IDs", async () => {
        const excluded = ["507f1f77bcf86cd799439011", "507f1f77bcf86cd799439012"];
        await postsApi.getExplore(20, excluded, "jwt");
        expect(httpClient).toHaveBeenCalledWith(
            "/posts/explore",
            { method: "GET", params: { limit: 20, exclude: excluded.join(",") } },
            "jwt",
            { includeMeta: true },
        );
    });

    it("omits the exclude parameter on the first request", async () => {
        await postsApi.getExplore(20, [], "jwt");
        expect(httpClient).toHaveBeenCalledWith(
            "/posts/explore",
            { method: "GET", params: { limit: 20 } },
            "jwt",
            { includeMeta: true },
        );
    });

    it("refuses more than 100 excluded IDs before making a request", () => {
        const ids = Array.from({ length: 101 }, (_, index) => index.toString(16).padStart(24, "0"));
        expect(() => postsApi.getExplore(20, ids, "jwt")).toThrow("Explore exclude limit exceeded");
        expect(httpClient).not.toHaveBeenCalled();
    });
});

describe("post details and editing", () => {
    it("uses the existing GET and PATCH contracts", async () => {
        await postsApi.getPost("post-a", "jwt");
        expect(httpClient).toHaveBeenCalledWith("/posts/post-a", { method: "GET" }, "jwt");
        await postsApi.editPost("post-a", { caption: "edited", image: null }, "jwt");
        const [url, options, token] = httpClient.mock.calls.at(-1);
        expect([url, options.method, token]).toEqual(["/posts/post-a", "PATCH", "jwt"]);
        expect(options.data.get("caption")).toBe("edited");
        expect(options.data.has("image")).toBe(false);
    });
});
