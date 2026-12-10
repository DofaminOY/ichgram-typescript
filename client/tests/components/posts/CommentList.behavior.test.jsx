import { act, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentList } from "../../../src/components/posts/CommentList";

function ownComment(overrides = {}) {
    return {
        id: "root",
        author: { id: "me", username: "me" },
        text: "Original text",
        createdAt: new Date().toISOString(),
        parentCommentId: null,
        ...overrides,
    };
}

function show(overrides = {}) {
    const props = {
        comments: [ownComment()],
        currentUserId: "me",
        loading: false,
        loadingMore: false,
        hasMore: false,
        error: "",
        onEdit: vi.fn().mockResolvedValue(undefined),
        onDelete: vi.fn().mockResolvedValue(undefined),
        onReply: vi.fn(),
        onRetry: vi.fn(),
        onLoadMore: vi.fn(),
        replyDisabled: false,
        ...overrides,
    };
    render(
        <MemoryRouter>
            <CommentList {...props} />
        </MemoryRouter>,
    );
    return props;
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("CommentList: поведение списка и отдельного комментария", () => {
    it("keeps draft editing local to one comment and hides author actions on other comments", () => {
        const other = ownComment({
            id: "other",
            author: { id: "alice", username: "alice" },
            text: "Other text",
        });
        const props = show({ comments: [ownComment(), other] });
        expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);
        expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1);
        fireEvent.click(screen.getByRole("button", { name: "Edit" }));
        const input = screen.getByRole("textbox", { name: "Edit comment" });
        expect(input.value).toBe("Original text");
        fireEvent.change(input, { target: { value: "Unsaved" } });
        expect(screen.getByText("Other text")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(screen.getByText("Original text")).toBeTruthy();
        expect(screen.queryByText("Unsaved")).toBeNull();
        expect(props.onEdit).not.toHaveBeenCalled();
    });

    it("rejects blank and unchanged drafts and counts Unicode code points", () => {
        show();
        fireEvent.click(screen.getByRole("button", { name: "Edit" }));
        const input = screen.getByRole("textbox", { name: "Edit comment" });
        const save = screen.getByRole("button", { name: "Save" });
        expect(save.disabled).toBe(true);
        fireEvent.change(input, { target: { value: "   " } });
        expect(save.disabled).toBe(true);
        fireEvent.change(input, { target: { value: "😀".repeat(1000) } });
        expect(input.value).toBe("😀".repeat(1000));
        expect(screen.getByText("1000 / 1000")).toBeTruthy();
        expect(save.disabled).toBe(false);
        fireEvent.change(input, { target: { value: "😀".repeat(1001) } });
        expect(input.value).toBe("😀".repeat(1000));
    });

    it("keeps the edit draft after a rejected request and retries with trimmed text", async () => {
        const onEdit = vi.fn().mockRejectedValueOnce(new Error("Edit failed"));
        onEdit.mockResolvedValueOnce(undefined);
        show({ onEdit });
        fireEvent.click(screen.getByRole("button", { name: "Edit" }));
        const input = screen.getByRole("textbox", { name: "Edit comment" });
        fireEvent.change(input, { target: { value: "  Updated  " } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect((await screen.findByRole("alert")).textContent).toBe("Edit failed");
        expect(input.value).toBe("  Updated  ");
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() =>
            expect(screen.queryByRole("textbox", { name: "Edit comment" })).toBeNull(),
        );
        expect(onEdit).toHaveBeenNthCalledWith(1, "root", "Updated");
        expect(onEdit).toHaveBeenNthCalledWith(2, "root", "Updated");
    });

    it("closes the edit window automatically while leaving deletion available", () => {
        vi.useFakeTimers();
        const comment = ownComment({ createdAt: new Date(Date.now() - 599_000).toISOString() });
        const props = show({ comments: [comment] });
        fireEvent.click(screen.getByRole("button", { name: "Edit" }));
        expect(screen.getByRole("textbox", { name: "Edit comment" })).toBeTruthy();
        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(screen.queryByRole("textbox", { name: "Edit comment" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
        expect(screen.getByRole("button", { name: "Delete" }).disabled).toBe(false);
        expect(screen.getByText("Original text")).toBeTruthy();
        expect(props.onEdit).not.toHaveBeenCalled();
    });

    it("requires deletion confirmation and permits retry after server failure", async () => {
        const confirm = vi
            .spyOn(window, "confirm")
            .mockReturnValueOnce(false)
            .mockReturnValue(true);
        const onDelete = vi.fn().mockRejectedValueOnce(new Error("Delete failed"));
        onDelete.mockResolvedValueOnce(undefined);
        show({ onDelete });
        const button = screen.getByRole("button", { name: "Delete" });
        fireEvent.click(button);
        expect(onDelete).not.toHaveBeenCalled();
        fireEvent.click(button);
        expect((await screen.findByRole("alert")).textContent).toBe("Delete failed");
        expect(button.disabled).toBe(false);
        fireEvent.click(button);
        await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(2));
        expect(onDelete).toHaveBeenLastCalledWith("root");
        expect(confirm).toHaveBeenCalledTimes(3);
    });

    it("preserves orphaned replies and the list pagination callback", () => {
        const reply = ownComment({ id: "reply", parentCommentId: "missing", text: "Orphan reply" });
        const props = show({ comments: [reply], hasMore: true });
        expect(screen.getByText("Original comment unavailable.")).toBeTruthy();
        expect(
            within(screen.getByRole("list", { name: "Replies" })).getByText("Orphan reply"),
        ).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Hide replies" }));
        expect(screen.queryByRole("list", { name: "Replies" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "View replies (1)" }));
        expect(screen.getByRole("list", { name: "Replies" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Load more comments" }));
        expect(props.onLoadMore).toHaveBeenCalledTimes(1);
    });

    it("shows a retry instead of pagination after a list loading error", () => {
        const props = show({ error: "Load failed", hasMore: true });
        expect(screen.getByRole("alert").textContent).toContain("Load failed");
        expect(screen.queryByRole("button", { name: "Load more comments" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        expect(props.onRetry).toHaveBeenCalledTimes(1);
    });
});
