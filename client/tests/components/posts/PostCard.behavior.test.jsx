import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithStore as render } from "../../helpers/renderWithStore";

const mocks = vi.hoisted(() => ({
    setLike: vi.fn(),
    getComments: vi.fn(),
    deletePost: vi.fn(),
    editPost: vi.fn(),
}));
vi.mock("../../../src/api/likesApi", () => ({ likesApi: { setLike: mocks.setLike } }));
vi.mock("../../../src/api/commentsApi", () => ({
    commentsApi: { getComments: mocks.getComments },
}));
vi.mock("../../../src/api/postsApi", () => ({
    postsApi: { deletePost: mocks.deletePost, editPost: mocks.editPost },
}));
vi.mock("../../../src/hooks/useAuth", () => ({
    useAuth: () => ({ token: "jwt", user: { id: "me", username: "me" } }),
}));
import { PostCard } from "../../../src/components/posts/PostCard";

const post = {
    id: "post-a",
    author: { id: "me", username: "me" },
    isOwner: true,
    isLiked: false,
    image: "data:image/png;base64,AA==",
    caption: "Original photo",
    likesCount: 1,
    commentsCount: 2,
};
const comment = {
    id: "comment-a",
    author: { id: "alice", username: "alice" },
    text: "First comment",
    createdAt: "2026-01-01T00:00:00.000Z",
    parentCommentId: null,
};

function show(overrides = {}) {
    const props = { post, onPostUpdate: vi.fn(), onPostDelete: vi.fn(), ...overrides };
    render(
        <MemoryRouter>
            <PostCard {...props} />
        </MemoryRouter>,
    );
    return props;
}

beforeEach(() => {
    vi.resetAllMocks();
    mocks.getComments.mockResolvedValue({ comments: [], hasMore: false });
});

describe("PostCard: поведение после разделения логики", () => {
    it("keeps likes pending per card and uses only the confirmed server count", async () => {
        let resolveLike;
        mocks.setLike.mockReturnValueOnce(
            new Promise((resolve) => {
                resolveLike = resolve;
            }),
        );
        const update = vi.fn();
        render(
            <MemoryRouter>
                <PostCard post={post} onPostUpdate={update} onPostDelete={vi.fn()} />
                <PostCard
                    post={{ ...post, id: "post-b" }}
                    onPostUpdate={update}
                    onPostDelete={vi.fn()}
                />
            </MemoryRouter>,
        );
        const [first, second] = screen.getAllByRole("button", { name: "Like this post" });
        fireEvent.click(first);
        expect(first.disabled).toBe(true);
        expect(second.disabled).toBe(false);
        expect(update).not.toHaveBeenCalled();
        expect(mocks.setLike).toHaveBeenCalledWith("post-a", true, "jwt");
        await act(async () => {
            resolveLike({ isLiked: true, likesCount: 9 });
        });
        expect(update).toHaveBeenCalledWith("post-a", { isLiked: true, likesCount: 9 });
        expect(first.disabled).toBe(false);
        expect(mocks.setLike).toHaveBeenCalledTimes(1);
    });

    it("keeps unlike failures visible and permits retry without changing the count", async () => {
        mocks.setLike.mockRejectedValueOnce(new Error("Like failed"));
        mocks.setLike.mockResolvedValueOnce({ isLiked: false, likesCount: 0 });
        const props = show({ post: { ...post, isLiked: true } });
        const button = screen.getByRole("button", { name: "Unlike" });
        fireEvent.click(button);
        expect(await screen.findByText("Like failed")).toBeTruthy();
        expect(props.onPostUpdate).not.toHaveBeenCalled();
        expect(button.disabled).toBe(false);
        fireEvent.click(button);
        await waitFor(() =>
            expect(props.onPostUpdate).toHaveBeenCalledWith("post-a", {
                isLiked: false,
                likesCount: 0,
            }),
        );
        expect(mocks.setLike).toHaveBeenNthCalledWith(2, "post-a", false, "jwt");
        expect(screen.queryByText("Like failed")).toBeNull();
    });

    it("loads feed comments on demand, merges overlapping cursor pages and reuses loaded data", async () => {
        mocks.getComments.mockResolvedValueOnce({
            comments: [comment],
            hasMore: true,
            nextCursor: "cursor-a",
        });
        mocks.getComments.mockResolvedValueOnce({
            comments: [
                comment,
                {
                    ...comment,
                    id: "comment-b",
                    text: "Second comment",
                    createdAt: "2026-01-02T00:00:00.000Z",
                },
            ],
            hasMore: false,
        });
        show();
        expect(mocks.getComments).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "View comments" }));
        expect(await screen.findByText("First comment")).toBeTruthy();
        expect(mocks.getComments).toHaveBeenNthCalledWith(1, "post-a", 1, 20, "jwt", null);
        fireEvent.click(screen.getByRole("button", { name: "Load more comments" }));
        expect(await screen.findByText("Second comment")).toBeTruthy();
        expect(mocks.getComments).toHaveBeenNthCalledWith(2, "post-a", 2, 20, "jwt", "cursor-a");
        expect(screen.getAllByText("First comment")).toHaveLength(1);
        fireEvent.click(screen.getByRole("button", { name: "Hide comments" }));
        fireEvent.click(screen.getByRole("button", { name: "View comments" }));
        expect(screen.getByText("Second comment")).toBeTruthy();
        expect(mocks.getComments).toHaveBeenCalledTimes(2);
    });

    it("hides mutation actions when the authenticated user is not the author", () => {
        show({ post: { ...post, author: { id: "other", username: "other" } } });
        fireEvent.click(screen.getByRole("button", { name: "Post actions" }));
        const dialog = screen.getByRole("dialog", { name: "Post actions" });
        expect(within(dialog).queryByRole("button", { name: "Edit" })).toBeNull();
        expect(within(dialog).queryByRole("button", { name: "Delete" })).toBeNull();
        expect(mocks.deletePost).not.toHaveBeenCalled();
    });

    it("requires confirmation and keeps a failed deletion open for retry", async () => {
        mocks.deletePost.mockRejectedValueOnce(new Error("Delete failed"));
        mocks.deletePost.mockResolvedValueOnce({ deleted: true });
        const props = show();
        fireEvent.click(screen.getByRole("button", { name: "Actions for my post" }));
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(mocks.deletePost).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
        expect(await screen.findByText("Delete failed")).toBeTruthy();
        expect(props.onPostDelete).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
        await waitFor(() => expect(props.onPostDelete).toHaveBeenCalledWith("post-a"));
        expect(mocks.deletePost).toHaveBeenCalledTimes(2);
        expect(mocks.deletePost).toHaveBeenLastCalledWith("post-a", "jwt");
        expect(props.onPostDelete).toHaveBeenCalledTimes(1);
    });

    it("opens the editor and propagates the saved post before closing it", async () => {
        const updated = { ...post, caption: "Updated photo" };
        mocks.editPost.mockResolvedValueOnce({ post: updated });
        const props = show();
        fireEvent.click(screen.getByRole("button", { name: "Actions for my post" }));
        fireEvent.click(screen.getByRole("button", { name: "Edit" }));
        const dialog = screen.getByRole("dialog", { name: "Edit post" });
        fireEvent.change(within(dialog).getByRole("textbox", { name: "Caption" }), {
            target: { value: "Updated photo" },
        });
        fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
        await waitFor(() => expect(props.onPostUpdate).toHaveBeenCalledWith("post-a", updated));
        expect(mocks.editPost).toHaveBeenCalledWith(
            "post-a",
            { image: null, caption: "Updated photo" },
            "jwt",
        );
        expect(screen.queryByRole("dialog", { name: "Edit post" })).toBeNull();
    });
});
