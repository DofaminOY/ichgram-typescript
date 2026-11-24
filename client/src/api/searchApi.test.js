import { describe, expect, it, vi } from "vitest";
import { httpClient } from "./httpClient";
import { searchApi } from "./searchApi";
import { messagesApi } from "./messagesApi";
vi.mock("./httpClient", () => ({ httpClient: vi.fn() }));

describe("searchApi", () => {
    it("passes query parameters, cancellation and pagination metadata to shared HTTP client", async () => {
        const signal = new AbortController().signal;
        const result = { data: { users: [] }, meta: { hasMore: true } };
        httpClient.mockResolvedValue(result);
        expect(await searchApi.searchUsers("a+b", "jwt", { page: 2, signal })).toEqual(result);
        expect(httpClient).toHaveBeenCalledWith(
            "/search/users",
            { params: { q: "a+b", page: 2, limit: 20 }, signal },
            "jwt",
            { includeMeta: true },
        );
    });
    it("preserves the data-only contract for Messages", async () => {
        httpClient.mockResolvedValue({ data: { users: [] }, meta: { hasMore: false } });
        expect(await messagesApi.searchUsers("alex", "jwt")).toEqual({ users: [] });
        expect(httpClient).toHaveBeenLastCalledWith(
            "/search/users",
            { params: { q: "alex", page: 1, limit: 10 }, signal: undefined },
            "jwt",
            { includeMeta: true },
        );
    });
});
