import { fireEvent, screen, within, waitFor } from "@testing-library/react";
import { renderWithStore as render } from "../../helpers/renderWithStore";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    getComments: vi.fn(),
    createComment: vi.fn(),
    editComment: vi.fn(),
    deleteComment: vi.fn(),
}));
vi.mock("../../../src/api/commentsApi", () => ({ commentsApi: mocks }));
vi.mock("../../../src/hooks/useAuth", () => ({
    useAuth: () => ({ token: "jwt", user: { id: "me" } }),
}));
import { PostCard } from "../../../src/components/posts/PostCard";
import { groupCommentThreads } from "../../../src/lib/commentThreads";

const post = {
    id: "post-a",
    author: { id: "owner", username: "owner" },
    image: "data:image/png;base64,AA==",
    caption: "Photo",
    likesCount: 0,
    commentsCount: 2,
};
const root = {
    id: "root",
    author: { id: "alice", username: "alice" },
    text: "Original",
    createdAt: "2026-01-01T00:00:00.000Z",
    parentCommentId: null,
};
const second = {
    id: "second",
    author: { id: "bob", username: "bob" },
    text: "Another root",
    createdAt: "2026-01-02T00:00:00.000Z",
    parentCommentId: null,
};
const reply = {
    id: "reply",
    author: { id: "me", username: "me" },
    text: "My answer",
    createdAt: "2026-01-03T00:00:00.000Z",
    parentCommentId: "root",
    replyTo: { id: "alice", username: "alice" },
};

function show() {
    const update = vi.fn();
    render(
        <MemoryRouter>
            <PostCard post={post} detail onPostUpdate={update} onPostDelete={vi.fn()} />
        </MemoryRouter>,
    );
    return update;
}

beforeEach(() => {
    vi.resetAllMocks();
    mocks.getComments.mockResolvedValue({ comments: [root, second], hasMore: false });
});

describe("Comment replies", () => {
    it("groups chronological replies under their root and preserves orphaned replies", () => {
        expect(groupCommentThreads([root, second, reply])).toEqual([
            { id: "root", root, replies: [reply] },
            { id: "second", root: second, replies: [] },
        ]);
        expect(groupCommentThreads([second, reply])[1]).toEqual({
            id: "root",
            root: null,
            replies: [reply],
        });
    });

    it("replies to the selected comment and shows the mention under its thread", async () => {
        mocks.createComment.mockResolvedValueOnce({ comment: reply });
        const update = show();
        const button = await screen.findByRole("button", { name: "Reply to @alice" });
        fireEvent.click(button);
        const input = screen.getByRole("textbox", { name: "Reply to @alice" });
        expect(document.activeElement).toBe(input);
        fireEvent.change(input, { target: { value: "My answer" } });
        fireEvent.click(screen.getByRole("button", { name: "Send" }));
        const list = await screen.findByRole("list", { name: "Replies to @alice" });
        expect(within(list).getByText("My answer")).toBeTruthy();
        expect(within(list).getByRole("link", { name: "@alice" }).getAttribute("href")).toBe(
            "/profile/alice",
        );
        expect(mocks.createComment).toHaveBeenCalledWith("post-a", "My answer", "jwt", "root");
        expect(update).toHaveBeenCalledTimes(1);
        expect(update.mock.calls[0][1]({ commentsCount: 2 })).toEqual({ commentsCount: 3 });
        expect(screen.getByRole("textbox", { name: "New comment" }).value).toBe("");
        fireEvent.click(screen.getByRole("button", { name: "Hide replies" }));
        expect(screen.queryByRole("list", { name: "Replies to @alice" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "View replies (1)" }));
        expect(screen.getByRole("list", { name: "Replies to @alice" })).toBeTruthy();
    });

    it("keeps the reply draft after a failed request and allows cancellation", async () => {
        mocks.createComment.mockRejectedValueOnce(new Error("Comment not found"));
        show();
        fireEvent.click(await screen.findByRole("button", { name: "Reply to @alice" }));
        const input = screen.getByRole("textbox", { name: "Reply to @alice" });
        fireEvent.change(input, { target: { value: "Keep me" } });
        fireEvent.click(screen.getByRole("button", { name: "Send" }));
        expect((await screen.findByRole("alert")).textContent).toBe("Comment not found");
        expect(input.value).toBe("Keep me");
        fireEvent.click(screen.getByRole("button", { name: "Cancel reply" }));
        expect(screen.getByRole("textbox", { name: "New comment" }).value).toBe("Keep me");
    });

    it("preserves editing and deletion for own replies and the original timestamp", async () => {
        const recent = { ...reply, createdAt: new Date().toISOString() };
        mocks.getComments.mockResolvedValueOnce({ comments: [root, recent], hasMore: false });
        const edited = { ...recent, text: "Edited answer", editedAt: new Date().toISOString() };
        mocks.editComment.mockResolvedValueOnce({ comment: edited });
        mocks.deleteComment.mockResolvedValueOnce({ deleted: true });
        const update = show();
        const list = await screen.findByRole("list", { name: "Replies to @alice" });
        fireEvent.click(within(list).getByRole("button", { name: "Edit" }));
        fireEvent.change(within(list).getByRole("textbox", { name: "Edit comment" }), {
            target: { value: "Edited answer" },
        });
        fireEvent.click(within(list).getByRole("button", { name: "Save" }));
        expect(await within(list).findByText("Edited answer")).toBeTruthy();
        expect(within(list).getByLabelText(/^Edited /)).toBeTruthy();
        expect(mocks.editComment).toHaveBeenCalledWith("post-a", "reply", "Edited answer", "jwt");
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
        try {
            fireEvent.click(within(list).getByRole("button", { name: "Delete" }));
            await waitFor(() => expect(screen.queryByText("Edited answer")).toBeNull());
            expect(mocks.deleteComment).toHaveBeenCalledWith("post-a", "reply", "jwt");
            expect(update.mock.calls[0][1]({ commentsCount: 2 })).toEqual({ commentsCount: 1 });
        } finally {
            confirm.mockRestore();
        }
    });

    it("passes the last server cursor to load more without counting local additions", async () => {
        mocks.getComments.mockResolvedValueOnce({
            comments: [root],
            hasMore: true,
            nextCursor: "cursor-a",
        });
        mocks.getComments.mockResolvedValueOnce({ comments: [reply], hasMore: false });
        show();
        fireEvent.click(await screen.findByRole("button", { name: "Load more comments" }));
        await waitFor(() =>
            expect(mocks.getComments).toHaveBeenCalledWith("post-a", 2, 20, "jwt", "cursor-a"),
        );
        expect(await screen.findByRole("list", { name: "Replies to @alice" })).toBeTruthy();
    });
});
