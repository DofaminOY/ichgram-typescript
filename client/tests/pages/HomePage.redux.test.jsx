import { MemoryRouter } from "react-router";
import { act, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithStore } from "../helpers/renderWithStore";
import { postCreated } from "../../src/store/navigationSlice";

const mocks = vi.hoisted(() => ({ getFeed: vi.fn() }));
vi.mock("../../src/hooks/useAuth", () => ({ useAuth: () => ({ token: "token" }) }));
vi.mock("../../src/api/postsApi", () => ({ postsApi: mocks }));
vi.mock("../../src/components/stories/StorySurfaces", () => ({ StoriesTray: () => null }));
vi.mock("../../src/components/posts/PostCard", () => ({
    PostCard: ({ post }) => <p>{post.caption}</p>,
}));
import { HomePage } from "../../src/pages/HomePage";

describe("Home Redux integration", () => {
    it("reads the server feed from Redux and refreshes it after post creation", async () => {
        mocks.getFeed.mockReset();
        mocks.getFeed
            .mockResolvedValueOnce({ posts: [{ id: "one", caption: "First post" }] })
            .mockResolvedValueOnce({ posts: [{ id: "two", caption: "New post" }] });
        const { store } = renderWithStore(
            <MemoryRouter>
                <HomePage />
            </MemoryRouter>,
        );
        await screen.findByText("First post");
        expect(Object.values(store.getState().feed)[0].feed.posts[0].id).toBe("one");
        act(() => store.dispatch(postCreated()));
        await screen.findByText("New post");
        expect(screen.queryByText("First post")).toBeNull();
        expect(Object.values(store.getState().feed)[0].feed.posts[0].id).toBe("two");
        expect(mocks.getFeed).toHaveBeenCalledTimes(2);
    });
});
