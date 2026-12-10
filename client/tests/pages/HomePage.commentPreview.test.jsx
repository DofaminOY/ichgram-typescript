import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithStore } from "../helpers/renderWithStore";

const mocks = vi.hoisted(() => ({
    getFeed: vi.fn(),
    getComments: vi.fn(),
    getComment: vi.fn(),
    session: { token: "token", user: { id: "me" } },
    setLike: vi.fn(),
    createComment: vi.fn(),
    editComment: vi.fn(),
    deleteComment: vi.fn(),
}));
vi.mock("../../src/api/postsApi", () => ({ postsApi: { getFeed: mocks.getFeed } }));
vi.mock("../../src/api/commentsApi", () => ({ commentsApi: mocks }));
vi.mock("../../src/hooks/useAuth", () => ({ useAuth: () => mocks.session }));
vi.mock("../../src/components/stories/StorySurfaces", () => ({
    StoriesTray: () => <div>Stories retained</div>,
}));
import { HomePage } from "../../src/pages/HomePage";

const preview = {
    id: "winner",
    author: { id: "alice", username: "alice" },
    text: "Preview body",
    createdAt: "2026-01-02T00:00:00.000Z",
    likesCount: 2,
    isLiked: false,
    parentCommentId: null,
};
const second = {
    ...preview,
    id: "other",
    author: { id: "bob", username: "bob" },
    text: "Other comment",
    likesCount: 1,
};
const post = {
    id: "post-a",
    author: { id: "owner", username: "owner" },
    caption: "Photo caption",
    image: "data:image/png;base64,AA==",
    createdAt: "2026-01-01T00:00:00.000Z",
    likesCount: 3,
    commentsCount: 2,
    isLiked: false,
    previewComment: preview,
};
function BrowserBack() {
    const navigate = useNavigate();
    return (
        <button type="button" onClick={() => navigate(-1)}>
            Browser Back
        </button>
    );
}
function show() {
    return renderWithStore(
        <MemoryRouter>
            <BrowserBack />
            <HomePage />
        </MemoryRouter>,
    );
}
beforeEach(() => {
    vi.resetAllMocks();
    mocks.session = { token: "token", user: { id: "me" } };
    mocks.getFeed.mockResolvedValue({ posts: [post] });
    mocks.getComments.mockResolvedValue({ comments: [preview, second], hasMore: false });
});

describe("Home comment preview and modal", () => {
    it("shows one ranked comment and the real count without fetching individual comments", async () => {
        show();
        await screen.findByText("Preview body");
        expect(screen.getByText("Photo caption")).toBeTruthy();
        expect(screen.getByRole("button", { name: "View all comments (2)" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Like comment" }).textContent).toBe("2");
        expect(screen.queryByText("Other comment")).toBeNull();
        expect(screen.getByText("Stories retained")).toBeTruthy();
        expect(mocks.getComments).not.toHaveBeenCalled();
    });
    it("opens a photo in the existing dialog and closes it with Escape without reloading the feed", async () => {
        show();
        const photo = await screen.findByRole("link", { name: "Open full photo by @owner" });
        expect(photo.getAttribute("href")).toBe("/posts/post-a");
        fireEvent.click(photo);
        const dialog = await screen.findByRole("dialog", { name: "Post by @owner" });
        expect(await within(dialog).findByText("Other comment")).toBeTruthy();
        fireEvent.keyDown(document, { key: "Escape" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getByText("Preview body")).toBeTruthy();
        expect(mocks.getFeed).toHaveBeenCalledTimes(1);
    });
    it("supports browser Back from the modal without discarding the feed", async () => {
        show();
        fireEvent.click(await screen.findByRole("button", { name: "View all comments (2)" }));
        await screen.findByRole("dialog");
        fireEvent.click(screen.getByRole("button", { name: "Browser Back" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(mocks.getFeed).toHaveBeenCalledTimes(1);
    });
    it("opens an empty post at the comment composer and closes with Escape", async () => {
        mocks.getFeed.mockResolvedValue({
            posts: [{ ...post, commentsCount: 0, previewComment: null }],
        });
        mocks.getComments.mockResolvedValue({ comments: [], hasMore: false });
        show();
        fireEvent.click(await screen.findByRole("button", { name: "Add a comment..." }));
        const dialog = await screen.findByRole("dialog");
        const input = within(dialog).getByRole("textbox", { name: "New comment" });
        await waitFor(() => expect(document.activeElement).toBe(input));
        fireEvent.keyDown(document, { key: "Escape" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(mocks.getFeed).toHaveBeenCalledTimes(1);
    });
    it("waits for the server and replaces the winner after a confirmed like", async () => {
        let resolve;
        mocks.setLike.mockReturnValueOnce(
            new Promise((done) => {
                resolve = done;
            }),
        );
        show();
        const button = await screen.findByRole("button", { name: "Like comment" });
        fireEvent.click(button);
        fireEvent.click(button);
        expect(button.disabled).toBe(true);
        expect(screen.getByText("Preview body")).toBeTruthy();
        await waitFor(() => expect(mocks.setLike).toHaveBeenCalledTimes(1));
        expect(mocks.setLike).toHaveBeenCalledWith("post-a", "winner", true, "token");
        await act(async () =>
            resolve({
                commentId: "winner",
                likesCount: 3,
                isLiked: true,
                commentsCount: 2,
                previewComment: { ...second, likesCount: 4 },
            }),
        );
        expect(await screen.findByText("Other comment")).toBeTruthy();
        expect(screen.queryByText("Preview body")).toBeNull();
        expect(screen.getByRole("button", { name: "Like comment" }).textContent).toBe("4");
    });
    it("keeps the previous reaction on network failure and allows retry", async () => {
        mocks.setLike.mockRejectedValueOnce(new Error("Offline"));
        mocks.setLike.mockResolvedValueOnce({
            commentId: "winner",
            likesCount: 3,
            isLiked: true,
            commentsCount: 2,
            previewComment: { ...preview, likesCount: 3, isLiked: true },
        });
        show();
        const button = await screen.findByRole("button", { name: "Like comment" });
        fireEvent.click(button);
        expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Offline");
        expect(button.textContent).toBe("2");
        fireEvent.click(button);
        const confirmed = await screen.findByRole("button", { name: "Unlike comment" });
        expect(confirmed.textContent).toBe("3");
    });
    it("loads a long preview comment directly, preserves the cursor and avoids duplicates", async () => {
        const height = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(80);
        const visible = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(30);
        mocks.getComments.mockResolvedValueOnce({
            comments: [second],
            hasMore: true,
            nextCursor: "cursor",
        });
        mocks.getComments.mockResolvedValueOnce({ comments: [preview], hasMore: false });
        mocks.getComment.mockResolvedValue({ comment: preview });
        try {
            show();
            fireEvent.click(await screen.findByRole("button", { name: "Read full comment" }));
            const dialog = await screen.findByRole("dialog");
            expect(await within(dialog).findByText("Preview body")).toBeTruthy();
            expect(mocks.getComment).toHaveBeenCalledWith("post-a", "winner", "token");
            fireEvent.click(within(dialog).getByRole("button", { name: "Load more comments" }));
            await waitFor(() =>
                expect(mocks.getComments).toHaveBeenCalledWith("post-a", 2, 20, "token", "cursor"),
            );
            await waitFor(() =>
                expect(
                    within(dialog).queryByRole("button", { name: "Load more comments" }),
                ).toBeNull(),
            );
            expect(within(dialog).getAllByText("Preview body")).toHaveLength(1);
        } finally {
            height.mockRestore();
            visible.mockRestore();
        }
    });
    it("expands a long caption locally instead of opening the dialog", async () => {
        const height = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(80);
        const visible = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(30);
        try {
            show();
            fireEvent.click(await screen.findByRole("button", { name: "Read full caption" }));
            expect(screen.getByRole("button", { name: "Show less caption" })).toBeTruthy();
            expect(screen.queryByRole("dialog")).toBeNull();
            expect(mocks.getComments).not.toHaveBeenCalled();
        } finally {
            height.mockRestore();
            visible.mockRestore();
        }
    });
    it("uses the server summary after adding a comment inside the dialog", async () => {
        const fresh = {
            ...preview,
            id: "fresh",
            text: "Fresh comment",
            author: { id: "me", username: "me" },
            likesCount: 0,
        };
        mocks.createComment.mockResolvedValue({
            comment: fresh,
            commentsCount: 3,
            previewComment: preview,
        });
        show();
        fireEvent.click(await screen.findByRole("button", { name: "View all comments (2)" }));
        const dialog = await screen.findByRole("dialog");
        await within(dialog).findByText("Other comment");
        fireEvent.change(within(dialog).getByRole("textbox", { name: "New comment" }), {
            target: { value: "Fresh comment" },
        });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
        expect(await within(dialog).findByText("Fresh comment")).toBeTruthy();
        fireEvent.keyDown(document, { key: "Escape" });
        await screen.findByRole("button", { name: "View all comments (3)" });
        expect(screen.getByText("Preview body")).toBeTruthy();
        expect(screen.queryByText("Fresh comment")).toBeNull();
    });
    it("synchronizes editing and deleting the winner without losing other comments", async () => {
        const owned = {
            ...preview,
            author: { id: "me", username: "me" },
            createdAt: new Date().toISOString(),
        };
        const edited = { ...owned, text: "Edited preview", editedAt: new Date().toISOString() };
        mocks.getFeed.mockResolvedValue({ posts: [{ ...post, previewComment: owned }] });
        mocks.getComments.mockResolvedValue({ comments: [owned, second], hasMore: false });
        mocks.editComment.mockResolvedValue({
            comment: edited,
            commentsCount: 2,
            previewComment: edited,
        });
        mocks.deleteComment.mockResolvedValue({
            deleted: true,
            commentsCount: 1,
            previewComment: second,
        });
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
        try {
            show();
            fireEvent.click(await screen.findByRole("button", { name: "View all comments (2)" }));
            const dialog = await screen.findByRole("dialog");
            fireEvent.click(await within(dialog).findByRole("button", { name: "Edit" }));
            fireEvent.change(within(dialog).getByRole("textbox", { name: "Edit comment" }), {
                target: { value: "Edited preview" },
            });
            fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
            expect(await within(dialog).findByText("Edited preview")).toBeTruthy();
            fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
            await waitFor(() => expect(within(dialog).queryByText("Edited preview")).toBeNull());
            fireEvent.keyDown(document, { key: "Escape" });
            expect(await screen.findByRole("button", { name: "View 1 comment" })).toBeTruthy();
            expect(screen.getByText("Other comment")).toBeTruthy();
            expect(screen.queryByText("Edited preview")).toBeNull();
        } finally {
            confirm.mockRestore();
        }
    });
    it("does not apply an old account's like response to a newly loaded feed", async () => {
        let resolve;
        mocks.setLike.mockReturnValueOnce(
            new Promise((done) => {
                resolve = done;
            }),
        );
        const { rerender } = show();
        fireEvent.click(await screen.findByRole("button", { name: "Like comment" }));
        await waitFor(() => expect(mocks.setLike).toHaveBeenCalledTimes(1));
        mocks.session = { token: "new-token", user: { id: "new-user" } };
        mocks.getFeed.mockResolvedValue({
            posts: [{ ...post, previewComment: { ...second, text: "New session preview" } }],
        });
        rerender(
            <MemoryRouter>
                <BrowserBack />
                <HomePage />
            </MemoryRouter>,
        );
        await screen.findByText("New session preview");
        await act(async () =>
            resolve({
                likesCount: 99,
                isLiked: true,
                commentsCount: 2,
                previewComment: { ...preview, text: "Stale response" },
            }),
        );
        expect(screen.getByText("New session preview")).toBeTruthy();
        expect(screen.queryByText("Stale response")).toBeNull();
    });
    it("keeps the normal comment list usable when the selected preview was deleted", async () => {
        const height = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(80);
        const visible = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(30);
        mocks.getComments.mockResolvedValue({ comments: [second], hasMore: false });
        mocks.getComment.mockRejectedValue(new Error("Comment not found"));
        try {
            show();
            fireEvent.click(await screen.findByRole("button", { name: "Read full comment" }));
            const dialog = await screen.findByRole("dialog");
            expect(await within(dialog).findByText("Other comment")).toBeTruthy();
            expect(within(dialog).getByText(/The selected comment is unavailable/)).toBeTruthy();
        } finally {
            height.mockRestore();
            visible.mockRestore();
        }
    });
});
