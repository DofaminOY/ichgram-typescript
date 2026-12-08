import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ createPost: vi.fn(), editPost: vi.fn() }));
vi.mock("../../../src/api/postsApi", () => ({ postsApi: mocks }));
vi.mock("../../../src/hooks/useAuth", () => ({
    useAuth: () => ({ token: "jwt", user: { username: "test" } }),
}));
import uploadPhoto from "../../../src/assets/icons/upload-photo.webp";
import { PostEditorDialog } from "../../../src/components/posts/PostEditorDialog";

describe("Post editor", () => {
    it("edits the caption without replacing the original photo", async () => {
        const updated = { id: "post-a", caption: "new", image: "old.jpg" };
        mocks.editPost.mockResolvedValue({ post: updated });
        const onCreated = vi.fn();
        render(
            <PostEditorDialog
                post={{ ...updated, caption: "old" }}
                onCreated={onCreated}
                onClose={vi.fn()}
            />,
        );
        expect(screen.getByRole("img", { name: "Photo preview" }).getAttribute("src")).toBe(
            "old.jpg",
        );
        fireEvent.change(screen.getByRole("textbox", { name: "Caption" }), {
            target: { value: "new" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Done" }));
        await waitFor(() => expect(onCreated).toHaveBeenCalledWith(updated));
        expect(mocks.editPost).toHaveBeenCalledWith(
            "post-a",
            { image: null, caption: "new" },
            "jwt",
        );
    });
    it("requires a photo when creating a post", async () => {
        render(<PostEditorDialog onCreated={vi.fn()} onClose={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "Share" }));
        expect(await screen.findByText("Choose a photo first.")).toBeTruthy();
        expect(mocks.createPost).not.toHaveBeenCalled();
    });
    it("keeps upload text and opens the emoji picker with the Figma assets", () => {
        const { container } = render(<PostEditorDialog onCreated={vi.fn()} onClose={vi.fn()} />);
        expect(
            Array.from(container.querySelectorAll("img")).some(
                (image) => image.getAttribute("src") === uploadPhoto,
            ),
        ).toBe(true);
        expect(screen.getByText("Choose photo")).toBeTruthy();
        expect(container.querySelector('[data-icon="emoji"]')).not.toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Add emoji" }));
        fireEvent.click(screen.getByRole("button", { name: "😀" }));
        expect(screen.getByRole("textbox", { name: "Caption" }).value).toBe("😀");
    });
});
