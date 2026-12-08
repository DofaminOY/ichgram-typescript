import { fireEvent, screen } from "@testing-library/react";
import { renderWithStore as render } from "../helpers/renderWithStore";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getPost: vi.fn() }));
vi.mock("../../src/api/postsApi", () => ({ postsApi: mocks }));
vi.mock("../../src/hooks/useAuth", () => ({ useAuth: () => ({ token: "jwt" }) }));
vi.mock("../../src/components/posts/PostCard", () => ({
    PostCard: ({ post, detail }) => <p>{detail ? post.caption : "Wrong layout"}</p>,
}));
import { PostPage } from "../../src/pages/PostPage";

/** Открывает постоянную ссылку без предварительного посещения профиля. */
function show() {
    return render(
        <MemoryRouter initialEntries={["/posts/post-a"]}>
            <Routes>
                <Route path="/posts/:postId" element={<PostPage />} />
                <Route path="/" element={<p>Home page</p>} />
            </Routes>
        </MemoryRouter>,
    );
}

describe("Direct post page", () => {
    it("loads the post by ID and displays its details", async () => {
        mocks.getPost.mockResolvedValueOnce({ post: { id: "post-a", caption: "A real caption" } });
        show();
        expect(await screen.findByText("A real caption")).toBeTruthy();
        expect(mocks.getPost).toHaveBeenCalledWith("post-a", "jwt");
    });
    it("closes a directly opened post safely to Home", async () => {
        mocks.getPost.mockResolvedValueOnce({ post: { id: "post-a", caption: "A real caption" } });
        show();
        fireEvent.click(await screen.findByRole("link", { name: "Close post details" }));
        expect(await screen.findByText("Home page")).toBeTruthy();
    });
    it("shows a meaningful error for a deleted post", async () => {
        mocks.getPost.mockRejectedValueOnce(new Error("Post not found"));
        show();
        expect((await screen.findByRole("alert")).textContent).toBe("Post not found");
        expect(screen.getByRole("link", { name: "Back to Home" }).getAttribute("href")).toBe("/");
    });
});
