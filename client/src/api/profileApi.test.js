import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./httpClient", () => ({ httpClient: vi.fn() }));
import { httpClient } from "./httpClient";
import { usersApi } from "./usersApi";
import { followsApi } from "./followsApi";

describe("profile transport", () => {
    beforeEach(() => vi.clearAllMocks());

    it("uses authenticated profile and paginated posts endpoints", async () => {
        await usersApi.getProfile("abc", "jwt");
        await usersApi.getPosts("abc", 2, 20, "jwt");
        expect(httpClient).toHaveBeenNthCalledWith(1, "/users/abc", { method: "GET" }, "jwt");
        expect(httpClient).toHaveBeenNthCalledWith(
            2,
            "/users/abc/posts",
            { method: "GET", params: { page: 2, limit: 20 } },
            "jwt",
            { includeMeta: true },
        );
    });

    it("sends profile fields and only explicitly selected photo", async () => {
        await usersApi.updateProfile(
            { username: "new_user", website: "", bio: "hi", image: null },
            "jwt",
        );
        const [, options, token] = httpClient.mock.calls[0];
        expect(options.method).toBe("PATCH");
        expect(token).toBe("jwt");
        expect(options.data.get("username")).toBe("new_user");
        expect(options.data.get("bio")).toBe("hi");
        expect(options.data.has("profile_image")).toBe(false);
    });

    it("follows and unfollows through the existing JWT endpoints", async () => {
        await followsApi.follow("abc", "jwt");
        await followsApi.unfollow("abc", "jwt");
        expect(httpClient).toHaveBeenNthCalledWith(
            1,
            "/users/abc/follow",
            { method: "PUT" },
            "jwt",
        );
        expect(httpClient).toHaveBeenNthCalledWith(
            2,
            "/users/abc/follow",
            { method: "DELETE" },
            "jwt",
        );
    });
});
