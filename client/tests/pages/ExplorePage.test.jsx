import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithStore } from "../helpers/renderWithStore";
import { MemoryRouter, useNavigate } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    getExplore: vi.fn(),
    auth: { token: "token-a" },
}));

vi.mock("../../src/hooks/useAuth", () => ({ useAuth: () => mocks.auth }));
vi.mock("../../src/api/postsApi", () => ({ postsApi: { getExplore: mocks.getExplore } }));
vi.mock("../../src/components/posts/PostGrid", () => ({
    PostGrid: ({ posts, onPostSelect }) => (
        <div data-testid="explore-grid">
            {posts.map((post) => (
                <button key={post.id} type="button" onClick={() => onPostSelect(post)}>
                    {post.id}
                </button>
            ))}
        </div>
    ),
}));
vi.mock("../../src/components/posts/PostDetailsDialog", () => ({
    PostDetailsDialog: ({ post, open, onClose }) =>
        open && post ? (
            <div role="dialog">
                {post.id}
                <button onClick={onClose}>Close</button>
            </div>
        ) : null,
}));

import { ExplorePage } from "../../src/pages/ExplorePage";

/** Формирует сокращённую серверную публикацию для тестирования интерфейса. */
function post(id) {
    return {
        id,
        author: {
            id: `author-${id}`,
            username: `user_${id}`,
            fullName: "Test",
            profileImage: null,
        },
        caption: "",
        image: "data:image/png;base64,AA==",
        createdAt: "2026-11-23T10:00:00.000Z",
        isOwner: false,
        isLiked: false,
        likesCount: 0,
        commentsCount: 0,
    };
}

function page(posts, hasMore = false) {
    return { data: { posts }, meta: { limit: 20, total: posts.length, hasMore } };
}

function BrowserHistory({ children }) {
    return (
        <MemoryRouter>
            <BackButton />
            {children}
        </MemoryRouter>
    );
}
function BackButton() {
    const navigate = useNavigate();
    return (
        <button type="button" onClick={() => navigate(-1)}>
            Browser Back
        </button>
    );
}
function render(ui) {
    return renderWithStore(ui, { wrapper: BrowserHistory });
}

describe("ExplorePage", () => {
    beforeEach(() => {
        mocks.auth.token = "token-a";
        mocks.getExplore.mockReset();
    });

    it("loads posts and uses meta.hasMore even if the server returns a full page", async () => {
        mocks.getExplore.mockResolvedValue(
            page(
                Array.from({ length: 20 }, (_, i) => post(`p-${i}`)),
                false,
            ),
        );
        render(<ExplorePage />);
        expect(await screen.findByText("p-0")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
        expect(mocks.getExplore).toHaveBeenCalledWith(20, [], "token-a");
    });

    it("loads more with exclude and filters repeated IDs", async () => {
        mocks.getExplore
            .mockResolvedValueOnce(page([post("a"), post("b")], true))
            .mockResolvedValueOnce(page([post("b"), post("c")], false));
        render(<ExplorePage />);
        await screen.findByText("a");
        fireEvent.click(screen.getByRole("button", { name: "Load more" }));
        await screen.findByText("c");
        expect(screen.getAllByText("b")).toHaveLength(1);
        expect(mocks.getExplore).toHaveBeenNthCalledWith(2, 20, ["a", "b"], "token-a");
    });

    it("stops pagination at 100 posts", async () => {
        mocks.getExplore.mockResolvedValue(
            page(
                Array.from({ length: 100 }, (_, i) => post(`p-${i}`)),
                true,
            ),
        );
        render(<ExplorePage />);
        await screen.findByText("p-99");
        expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
        expect(mocks.getExplore).toHaveBeenCalledTimes(1);
    });

    it("does not display a stale response after changing tokens", async () => {
        let resolveOld;
        mocks.getExplore
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        resolveOld = resolve;
                    }),
            )
            .mockResolvedValueOnce(page([post("new-user")], false));

        const view = render(<ExplorePage />);
        mocks.auth.token = "token-b";
        view.rerender(<ExplorePage />);
        expect(await screen.findByText("new-user")).toBeTruthy();
        await act(async () => {
            resolveOld(page([post("old-user")], false));
        });
        expect(screen.queryByText("old-user")).toBeNull();
        expect(screen.getByText("new-user")).toBeTruthy();
    });

    it("opens and closes a selected post", async () => {
        mocks.getExplore.mockResolvedValue(page([post("a")], false));
        render(<ExplorePage />);
        fireEvent.click(await screen.findByRole("button", { name: "a" }));
        expect(screen.getByRole("dialog").textContent).toContain("a");
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("closes on browser Back without fetching the grid again", async () => {
        mocks.getExplore.mockResolvedValue(page([post("a")], false));
        render(<ExplorePage />);
        fireEvent.click(await screen.findByRole("button", { name: "a" }));
        expect(screen.getByRole("dialog")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Browser Back" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(mocks.getExplore).toHaveBeenCalledTimes(1);
    });

    it("shows an empty state when no posts are available", async () => {
        mocks.getExplore.mockResolvedValue(page([], false));
        render(<ExplorePage />);
        expect(await screen.findByText("No posts to explore")).toBeTruthy();
    });

    it("shows request errors and stops loading", async () => {
        mocks.getExplore.mockRejectedValue(new Error("Network unavailable"));
        render(<ExplorePage />);
        const error = await screen.findByRole("alert");
        expect(error.textContent).toContain("Network unavailable");
        expect(screen.queryByText("Loading posts...")).toBeNull();
    });
});
