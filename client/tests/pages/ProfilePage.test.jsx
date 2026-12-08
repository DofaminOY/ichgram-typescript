import { act, fireEvent, screen } from "@testing-library/react";
import { renderWithStore as render } from "../helpers/renderWithStore";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
    token: "jwt-a",
    user: { id: "507f1f77bcf86cd799439011", username: "owner" },
    getProfile: vi.fn(),
    getPosts: vi.fn(),
    follow: vi.fn(),
    unfollow: vi.fn(),
    clearSession: vi.fn(),
}));

vi.mock("../../src/hooks/useAuth", () => ({
    useAuth: () => ({ token: mock.token, user: mock.user, clearSession: mock.clearSession }),
}));
vi.mock("../../src/api/usersApi", () => ({
    usersApi: { getProfile: mock.getProfile, getPosts: mock.getPosts },
}));
vi.mock("../../src/api/followsApi", () => ({
    followsApi: { follow: mock.follow, unfollow: mock.unfollow },
}));
vi.mock("../../src/components/posts/PostDetailsDialog", () => ({
    PostDetailsDialog: ({ open, post }) =>
        open && post ? <div role="dialog">{post.id}</div> : null,
}));

vi.mock("../../src/api/storiesApi", () => ({
    storiesApi: { list: vi.fn().mockResolvedValue({ groups: [] }) },
}));
import { ProfilePage } from "../../src/pages/ProfilePage";

const otherId = "507f1f77bcf86cd799439012";
function profile(id, username) {
    return {
        user: {
            id,
            username,
            fullName: "Example User",
            bio: "",
            website: null,
            profileImage: null,
        },
        counts: { posts: 0, followers: 0, following: 0 },
        isFollowing: false,
    };
}
function posts(items, hasMore = false) {
    return { data: { posts: items }, meta: { page: 1, limit: 20, hasMore } };
}
function post(id) {
    return {
        id,
        author: { id: otherId, username: "other" },
        image: "data:image/png;base64,AA==",
        caption: "",
    };
}
function show(path = "/profile/me") {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/profile/:userId" element={<ProfilePage />} />
            </Routes>
        </MemoryRouter>,
    );
}

describe("ProfilePage", () => {
    beforeEach(() => {
        mock.token = "jwt-a";
        mock.user = { id: "507f1f77bcf86cd799439011", username: "owner" };
        mock.getProfile.mockReset();
        mock.getPosts.mockReset();
        mock.follow.mockReset();
        mock.unfollow.mockReset();
    });

    it("shows an empty own profile with real zero counts and Edit profile", async () => {
        mock.getProfile.mockResolvedValue(profile(mock.user.id, "owner"));
        mock.getPosts.mockResolvedValue(posts([]));
        const { container } = show();
        expect(await screen.findByText("owner")).toBeTruthy();
        expect(screen.getByRole("link", { name: "Edit profile" }).getAttribute("href")).toBe(
            "/settings/profile",
        );
        expect(screen.getByText("No posts yet")).toBeTruthy();
        expect(container.querySelector('button[aria-label="Log out"]')).not.toBeNull();
        expect(screen.getAllByText("0")).toHaveLength(3);
        expect(mock.getProfile).toHaveBeenCalledWith(mock.user.id, "jwt-a");
    });

    it("supports follow and message on another profile", async () => {
        mock.getProfile.mockResolvedValue(profile(otherId, "other"));
        mock.getPosts.mockResolvedValue(posts([]));
        mock.follow.mockResolvedValue({ isFollowing: true, followersCount: 1 });
        const { container } = show(`/profile/${otherId}`);
        await screen.findByText("other");
        expect(container.querySelector('button[aria-label="Log out"]')).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Follow" }));
        expect(await screen.findByRole("button", { name: "Following" })).toBeTruthy();
        expect(mock.follow).toHaveBeenCalledWith(otherId, "jwt-a");
        expect(screen.getByRole("link", { name: "Message" }).getAttribute("href")).toBe(
            `/messages/${otherId}`,
        );
        expect(screen.getByText("1")).toBeTruthy();
    });

    it("respects server hasMore even when results contain a full page", async () => {
        mock.getProfile.mockResolvedValue(profile(otherId, "other"));
        mock.getPosts.mockResolvedValue(
            posts(
                Array.from({ length: 20 }, (_, i) => post(`post-${i}`)),
                false,
            ),
        );
        show(`/profile/${otherId}`);
        expect((await screen.findAllByRole("button", { name: "Open post by @other" })).length).toBe(
            20,
        );
        expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    });

    it("ignores responses from a previous JWT session", async () => {
        let finishA;
        mock.getProfile
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        finishA = resolve;
                    }),
            )
            .mockResolvedValueOnce(profile(mock.user.id, "new-session"));
        mock.getPosts.mockResolvedValue(posts([]));
        const view = show();
        mock.token = "jwt-b";
        view.rerender(
            <MemoryRouter initialEntries={["/profile/me"]}>
                <Routes>
                    <Route path="/profile/:userId" element={<ProfilePage />} />
                </Routes>
            </MemoryRouter>,
        );
        expect(await screen.findByText("new-session")).toBeTruthy();
        await act(async () => finishA(profile(mock.user.id, "old-session")));
        expect(screen.queryByText("old-session")).toBeNull();
    });
});
