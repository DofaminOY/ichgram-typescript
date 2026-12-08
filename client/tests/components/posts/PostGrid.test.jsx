import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PostGrid } from "../../../src/components/posts/PostGrid";

describe("PostGrid", () => {
    it("shows images and reports a selected post", () => {
        const selected = vi.fn();
        const post = {
            id: "post-a",
            image: "data:image/png;base64,AA==",
            caption: "A caption",
            author: { username: "testuser" },
        };
        render(<PostGrid posts={[post]} onPostSelect={selected} />);
        expect(screen.getByAltText("A caption").getAttribute("src")).toBe(post.image);
        fireEvent.click(screen.getByRole("button", { name: "Open post by @testuser" }));
        expect(selected).toHaveBeenCalledWith(post);
    });
});
