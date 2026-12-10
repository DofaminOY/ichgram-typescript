import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/api/httpClient", () => ({ httpClient: vi.fn() }));
import { httpClient } from "../../src/api/httpClient";
import { usersApi } from "../../src/api/usersApi";
import { followsApi } from "../../src/api/followsApi";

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
        expect(options.data.has("fullName")).toBe(false);
        expect(options.data.has("profile_image")).toBe(false);
        expect(options.data.has("remove_profile_image")).toBe(false);
    });

    it("sends a changed full name through the existing multipart endpoint", async () => {
        await usersApi.updateProfile(
            { username: "owner", fullName: "New name", website: "", bio: "", image: null },
            "jwt",
        );
        const [path, options, token] = httpClient.mock.calls[0];
        expect(path).toBe("/users/me");
        expect(options.method).toBe("PATCH");
        expect(options.data.get("fullName")).toBe("New name");
        expect(options.data.has("fullNameChangedAt")).toBe(false);
        expect(token).toBe("jwt");
    });

    it("sends an explicit removal flag without uploading an image", async () => {
        await usersApi.updateProfile(
            { username: "owner", website: "", bio: "", image: null, removePhoto: true },
            "jwt",
        );
        const [path, options, token] = httpClient.mock.calls[0];
        expect(path).toBe("/users/me");
        expect(token).toBe("jwt");
        expect(options.method).toBe("PATCH");
        expect(options.data.get("remove_profile_image")).toBe("true");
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
