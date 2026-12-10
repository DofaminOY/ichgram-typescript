import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithStore as render } from "../helpers/renderWithStore";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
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
    PostDetailsDialog: ({ open, post, onClose, onPostUpdate, onPostDelete }) =>
        open && post ? (
            <div role="dialog">
                <span>{post.id}</span>
                <span>{post.caption}</span>
                <button type="button" onClick={() => onPostUpdate(post.id, { caption: "Edited" })}>
                    Edit fixture post
                </button>
                <button
                    type="button"
                    onClick={() =>
                        onPostUpdate(post.id, (current) => ({ caption: `${current.caption}!` }))
                    }
                >
                    Patch fixture post
                </button>
                <button type="button" onClick={() => onPostDelete(post.id)}>
                    Delete fixture post
                </button>
                <button type="button" onClick={onClose}>
                    Close fixture post
                </button>
            </div>
        ) : null,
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
function BackButton() {
    const navigate = useNavigate();
    return (
        <button type="button" onClick={() => navigate(-1)}>
            Browser Back
        </button>
    );
}
function show(path = "/profile/me") {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <BackButton />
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
                <BackButton />
                <Routes>
                    <Route path="/profile/:userId" element={<ProfilePage />} />
                </Routes>
            </MemoryRouter>,
        );
        expect(await screen.findByText("new-session")).toBeTruthy();
        await act(async () => finishA(profile(mock.user.id, "old-session")));
        expect(screen.queryByText("old-session")).toBeNull();
    });

    it("shows a loading failure without displaying profile data", async () => {
        mock.getProfile.mockRejectedValue(new Error("Profile unavailable"));
        mock.getPosts.mockResolvedValue(posts([]));
        show(`/profile/${otherId}`);
        expect((await screen.findByRole("alert")).textContent).toContain("Profile unavailable");
        expect(screen.queryByRole("heading", { name: "other" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    });

    it("deduplicates initial and subsequent pages and retries the same failed page", async () => {
        mock.getProfile.mockResolvedValue(profile(otherId, "other"));
        mock.getPosts
            .mockResolvedValueOnce(posts([post("a"), post("a"), post("b")], true))
            .mockRejectedValueOnce(new Error("Page unavailable"))
            .mockResolvedValueOnce(posts([post("b"), post("c"), post("c")], false));
        show(`/profile/${otherId}`);
        expect(await screen.findAllByRole("button", { name: "Open post by @other" })).toHaveLength(
            2,
        );
        fireEvent.click(screen.getByRole("button", { name: "Load more" }));
        expect((await screen.findByRole("alert")).textContent).toContain("Page unavailable");
        expect(screen.getAllByRole("button", { name: "Open post by @other" })).toHaveLength(2);
        fireEvent.click(screen.getByRole("button", { name: "Load more" }));
        await waitFor(() => {
            expect(screen.getAllByRole("button", { name: "Open post by @other" })).toHaveLength(3);
        });
        expect(mock.getPosts.mock.calls).toEqual([
            [otherId, 1, 20, "jwt-a"],
            [otherId, 2, 20, "jwt-a"],
            [otherId, 2, 20, "jwt-a"],
        ]);
        expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("keeps server-confirmed follow state on failure and supports retry and unfollow", async () => {
        mock.getProfile.mockResolvedValue(profile(otherId, "other"));
        mock.getPosts.mockResolvedValue(posts([]));
        let rejectFollow;
        mock.follow
            .mockImplementationOnce(
                () =>
                    new Promise((_, reject) => {
                        rejectFollow = reject;
                    }),
            )
            .mockResolvedValueOnce({ isFollowing: true, followersCount: 3 });
        mock.unfollow.mockResolvedValue({ isFollowing: false, followersCount: 2 });
        show(`/profile/${otherId}`);
        fireEvent.click(await screen.findByRole("button", { name: "Follow" }));
        const pending = screen.getByRole("button", { name: "Updating..." });
        expect(pending.disabled).toBe(true);
        expect(pending.getAttribute("aria-pressed")).toBe("false");
        await act(async () => rejectFollow(new Error("Follow unavailable")));
        expect(screen.getByRole("alert").textContent).toContain("Follow unavailable");
        fireEvent.click(screen.getByRole("button", { name: "Follow" }));
        const following = await screen.findByRole("button", { name: "Following" });
        expect(screen.getByText("3")).toBeTruthy();
        fireEvent.click(following);
        expect(await screen.findByRole("button", { name: "Follow" })).toBeTruthy();
        expect(mock.unfollow).toHaveBeenCalledWith(otherId, "jwt-a");
        expect(screen.getByText("2")).toBeTruthy();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("synchronizes post updates and deletion with the grid and the selected dialog", async () => {
        const initial = profile(mock.user.id, "owner");
        initial.counts.posts = 2;
        mock.getProfile.mockResolvedValue(initial);
        mock.getPosts.mockResolvedValue(posts([post("a"), post("b")]));
        show();
        const tiles = await screen.findAllByRole("button", { name: "Open post by @other" });
        fireEvent.click(tiles[0]);
        const dialog = screen.getByRole("dialog");
        expect(within(dialog).getByText("a")).toBeTruthy();
        fireEvent.click(within(dialog).getByRole("button", { name: "Edit fixture post" }));
        expect(within(dialog).getByText("Edited")).toBeTruthy();
        fireEvent.click(within(dialog).getByRole("button", { name: "Patch fixture post" }));
        expect(within(dialog).getByText("Edited!")).toBeTruthy();
        expect(screen.getByAltText("Edited!")).toBeTruthy();
        fireEvent.click(within(dialog).getByRole("button", { name: "Close fixture post" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        fireEvent.click(screen.getAllByRole("button", { name: "Open post by @other" })[0]);
        expect(within(screen.getByRole("dialog")).getByText("Edited!")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Delete fixture post" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.getAllByRole("button", { name: "Open post by @other" })).toHaveLength(1);
        expect(screen.getByText("1")).toBeTruthy();
    });

    it("closes the profile post on browser Back without refetching the profile", async () => {
        mock.getProfile.mockResolvedValue(profile(mock.user.id, "owner"));
        mock.getPosts.mockResolvedValue(posts([post("a")]));
        show();
        fireEvent.click(await screen.findByRole("button", { name: "Open post by @other" }));
        expect(screen.getByRole("dialog")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Browser Back" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(mock.getProfile).toHaveBeenCalledTimes(1);
        expect(mock.getPosts).toHaveBeenCalledTimes(1);
    });

    it("ignores a pending follow response after switching to a new JWT session", async () => {
        let finishFollow;
        mock.getProfile
            .mockResolvedValueOnce(profile(otherId, "other"))
            .mockResolvedValueOnce(profile(otherId, "new-session"));
        mock.getPosts.mockResolvedValue(posts([]));
        mock.follow.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finishFollow = resolve;
                }),
        );
        const view = show(`/profile/${otherId}`);
        fireEvent.click(await screen.findByRole("button", { name: "Follow" }));
        mock.token = "jwt-b";
        view.rerender(
            <MemoryRouter initialEntries={[`/profile/${otherId}`]}>
                <BackButton />
                <Routes>
                    <Route path="/profile/:userId" element={<ProfilePage />} />
                </Routes>
            </MemoryRouter>,
        );
        await screen.findByText("new-session");
        await act(async () => finishFollow({ isFollowing: true, followersCount: 99 }));
        expect(screen.getByRole("button", { name: "Follow" })).toBeTruthy();
        expect(screen.queryByText("99")).toBeNull();
    });

    it("ignores a pending posts page after switching to a new JWT session", async () => {
        let finishPage;
        mock.getProfile
            .mockResolvedValueOnce(profile(otherId, "other"))
            .mockResolvedValueOnce(profile(otherId, "new-session"));
        mock.getPosts
            .mockResolvedValueOnce(posts([post("old-first")], true))
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        finishPage = resolve;
                    }),
            )
            .mockResolvedValueOnce(posts([post("new-first")]));
        const view = show(`/profile/${otherId}`);
        fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
        mock.token = "jwt-b";
        view.rerender(
            <MemoryRouter initialEntries={[`/profile/${otherId}`]}>
                <BackButton />
                <Routes>
                    <Route path="/profile/:userId" element={<ProfilePage />} />
                </Routes>
            </MemoryRouter>,
        );
        await screen.findByText("new-session");
        await act(async () => finishPage(posts([post("old-late")])));
        const tiles = screen.getAllByRole("button", { name: "Open post by @other" });
        expect(tiles).toHaveLength(1);
        fireEvent.click(tiles[0]);
        expect(within(screen.getByRole("dialog")).getByText("new-first")).toBeTruthy();
    });
});
