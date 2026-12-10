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
    it("has no visible close button and supports a stationary backdrop tap", () => {
        const onClose = vi.fn();
        render(<PostDetailsDialog post={post} open onClose={onClose} />);
        const dialog = screen.getByRole("dialog");
        const backdrop = dialog.parentElement;
        expect(screen.queryByRole("button", { name: "Close post details" })).toBeNull();
        expect(document.activeElement).toBe(dialog);
        function pointer(target, type, x, y) {
            const event = new Event(type, { bubbles: true, cancelable: true });
            Object.defineProperties(event, {
                pointerId: { value: 1 },
                isPrimary: { value: true },
                button: { value: 0 },
                clientX: { value: x },
                clientY: { value: y },
            });
            fireEvent(target, event);
        }
        pointer(dialog, "pointerdown", 10, 10);
        pointer(backdrop, "pointerup", 10, 10);
        pointer(backdrop, "pointerdown", 10, 10);
        pointer(backdrop, "pointerup", 10, 80);
        expect(onClose).not.toHaveBeenCalled();
        pointer(backdrop, "pointerdown", 10, 10);
        pointer(backdrop, "pointerup", 12, 12);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("does not close the parent dialog with Escape while post actions are open", () => {
        const onClose = vi.fn();
        render(<PostDetailsDialog post={post} open onClose={onClose} />);
        const child = document.createElement("div");
        child.dataset.postChild = "true";
        document.body.append(child);
        try {
            fireEvent.keyDown(document, { key: "Escape" });
            expect(onClose).not.toHaveBeenCalled();
        } finally {
            child.remove();
        }
        fireEvent.keyDown(document, { key: "Escape" });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("keeps keyboard focus inside the modal without the removed close button", () => {
        render(<PostDetailsDialog post={post} open onClose={vi.fn()} />);
        const dialog = screen.getByRole("dialog");
        const like = screen.getByRole("button", { name: "Like" });
        const remove = screen.getByRole("button", { name: "Delete" });
        // jsdom не рассчитывает размеры: имитируем видимые кнопки.
        const rects = [new DOMRect(0, 0, 32, 32)];
        const likeRects = vi.spyOn(like, "getClientRects").mockReturnValue(rects);
        const deleteRects = vi.spyOn(remove, "getClientRects").mockReturnValue(rects);
        try {
            expect(document.activeElement).toBe(dialog);
            fireEvent.keyDown(document, { key: "Tab" });
            expect(document.activeElement).toBe(like);
            fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
            expect(document.activeElement).toBe(remove);
            fireEvent.keyDown(document, { key: "Tab" });
            expect(document.activeElement).toBe(like);
        } finally {
            likeRects.mockRestore();
            deleteRects.mockRestore();
        }
    });
});
