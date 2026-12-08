import { screen } from "@testing-library/react";
import { renderWithStore as render } from "../../helpers/renderWithStore";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../src/hooks/useAuth", () => ({ useAuth: () => ({ token: null, user: null }) }));

import { PostCard } from "../../../src/components/posts/PostCard";

const post = {
    id: "post-a",
    image: "data:image/png;base64,AA==",
    caption: "Original photo",
    author: { id: "user-a", username: "testuser" },
    likesCount: 0,
    commentsCount: 0,
};

/** Проверяет переход из обрезанного превью к полной публикации. */
describe("Post photo presentation", () => {
    it("links the feed photo to the full post and keeps its original source", () => {
        render(
            <MemoryRouter>
                <PostCard post={post} onPostUpdate={vi.fn()} onPostDelete={vi.fn()} />
            </MemoryRouter>,
        );
        expect(
            screen.getByRole("link", { name: "Open full photo by @testuser" }).getAttribute("href"),
        ).toBe("/posts/post-a");
        expect(screen.getByRole("img", { name: "Original photo" }).getAttribute("src")).toBe(
            post.image,
        );
        expect(screen.getByRole("img", { name: "Original photo" }).style.transform).toBe("");
    });

    it("shows the original image without a self-link in the detailed view", () => {
        render(
            <MemoryRouter>
                <PostCard post={post} detail onPostUpdate={vi.fn()} onPostDelete={vi.fn()} />
            </MemoryRouter>,
        );
        expect(screen.queryByRole("link", { name: "Open full photo by @testuser" })).toBeNull();
        expect(screen.getByRole("img", { name: "Original photo" }).getAttribute("src")).toBe(
            post.image,
        );
    });
});
