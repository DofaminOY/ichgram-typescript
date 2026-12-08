import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { PostActionsDialog } from "../../../src/components/posts/PostActionsDialog";

/** Открывает меню с контролируемыми правами автора. */
function show(isOwner, overrides = {}) {
    const props = {
        postId: "post-a",
        isOwner,
        onClose: vi.fn(),
        onDelete: vi.fn(),
        onEdit: vi.fn(),
        pending: false,
        error: "",
        ...overrides,
    };
    render(
        <MemoryRouter>
            <PostActionsDialog {...props} />
        </MemoryRouter>,
    );
    return props;
}

describe("Post actions", () => {
    it("shows five actions and confirms deletion before calling API", () => {
        const props = show(true);
        expect(screen.getByRole("link", { name: "Go to post" }).getAttribute("href")).toBe(
            "/posts/post-a",
        );
        expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Edit" }));
        expect(props.onEdit).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(props.onDelete).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
        expect(props.onDelete).toHaveBeenCalledTimes(1);
    });
    it("never exposes edit or delete for another author's post", () => {
        show(false);
        expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
        expect(screen.getByRole("link", { name: "Go to post" })).toBeTruthy();
    });
    it("copies a canonical post URL", async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
        try {
            const props = show(true);
            fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
            await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
            expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/posts/post-a`);
        } finally {
            if (original) Object.defineProperty(navigator, "clipboard", original);
            else delete navigator.clipboard;
        }
    });
});
