import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../src/components/posts/PostCard", () => ({
    PostCard: ({ post, onPostUpdate, onPostDelete }) => (
        <div>
            <span>{post.id}</span>
            <button type="button" onClick={() => onPostUpdate(post.id, { isLiked: true })}>
                Like
            </button>
            <button type="button" onClick={() => onPostDelete(post.id)}>
                Delete
            </button>
        </div>
    ),
}));

import { PostDetailsDialog } from "../../../src/components/posts/PostDetailsDialog";

const post = { id: "post-a", author: { username: "test" } };

describe("PostDetailsDialog", () => {
    it("is hidden when closed", () => {
        render(<PostDetailsDialog post={post} open={false} onClose={vi.fn()} />);
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("passes updates to PostCard and closes on Escape", () => {
        const onClose = vi.fn();
        const onPostUpdate = vi.fn();
        render(
            <PostDetailsDialog
                post={post}
                open
                onClose={onClose}
                onPostUpdate={onPostUpdate}
                onPostDelete={vi.fn()}
            />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Like" }));
        expect(onPostUpdate).toHaveBeenCalledWith("post-a", { isLiked: true });
        fireEvent.keyDown(document, { key: "Escape" });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("closes after PostCard confirms a deletion", () => {
        const onClose = vi.fn();
        const onPostDelete = vi.fn();
        render(
            <PostDetailsDialog
                post={post}
                open
                onClose={onClose}
                onPostUpdate={vi.fn()}
                onPostDelete={onPostDelete}
            />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(onPostDelete).toHaveBeenCalledWith("post-a");
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
