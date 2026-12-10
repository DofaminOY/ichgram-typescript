import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { describe, expect, it } from "vitest";
import { usePostDialogHistory } from "../../../src/hooks/posts/usePostDialogHistory";

const posts = [{ id: "post-a" }];
function Fixture({ userId, scope }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { selectedPost, openPost, closePost } = usePostDialogHistory({
        posts,
        userId,
        scope,
        stateKey: "fixturePost",
    });
    return (
        <>
            <p>{location.pathname}</p>
            <output aria-label="History state">{JSON.stringify(location.state)}</output>
            <button
                type="button"
                onClick={() => {
                    openPost(posts[0]);
                    openPost(posts[0]);
                }}
            >
                Open twice
            </button>
            <button type="button" onClick={() => navigate(-1)}>
                Browser Back
            </button>
            <button type="button" onClick={() => navigate(1)}>
                Browser Forward
            </button>
            {selectedPost && (
                <section role="dialog" aria-label="Selected post">
                    {selectedPost.id}
                    <button
                        type="button"
                        onClick={() => {
                            closePost();
                            closePost();
                        }}
                    >
                        Close twice
                    </button>
                </section>
            )}
        </>
    );
}
function tree(userId = "viewer-a", scope = "profile-a") {
    return (
        <MemoryRouter initialEntries={["/before", "/profile"]} initialIndex={1}>
            <Fixture userId={userId} scope={scope} />
        </MemoryRouter>
    );
}
describe("Post dialog history", () => {
    it("pushes only one history entry and does not go back twice", async () => {
        const previousOverflow = document.body.style.overflow;
        render(tree());
        fireEvent.click(screen.getByRole("button", { name: "Open twice" }));
        expect(await screen.findByRole("dialog")).toBeTruthy();
        expect(document.body.style.overflow).toBe("hidden");
        expect(JSON.parse(screen.getByLabelText("History state").textContent)).toEqual({
            fixturePost: { postId: "post-a", userId: "viewer-a", scope: "profile-a" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Close twice" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getByText("/profile")).toBeTruthy();
        expect(document.body.style.overflow).toBe(previousOverflow);
        fireEvent.click(screen.getByRole("button", { name: "Browser Back" }));
        expect(await screen.findByText("/before")).toBeTruthy();
    });
    it("restores the same post on Forward without changing the route", async () => {
        render(tree());
        fireEvent.click(screen.getByRole("button", { name: "Open twice" }));
        await screen.findByRole("dialog");
        fireEvent.click(screen.getByRole("button", { name: "Browser Back" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Browser Forward" }));
        expect((await screen.findByRole("dialog")).textContent).toContain("post-a");
        expect(screen.getByText("/profile")).toBeTruthy();
    });
    it("does not reuse another account or profile's selection", async () => {
        const { rerender } = render(tree());
        fireEvent.click(screen.getByRole("button", { name: "Open twice" }));
        await screen.findByRole("dialog");
        rerender(tree("viewer-b"));
        expect(screen.queryByRole("dialog")).toBeNull();
        rerender(tree("viewer-a", "profile-b"));
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});
