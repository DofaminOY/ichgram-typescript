import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithStore as render } from "../../test/renderWithStore";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { notificationsApi } from "../../api/notificationsApi";
import { formatRelativeTime } from "../../lib/formatRelativeTime";

vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ token: "test-token" }) }));
vi.mock("../../api/notificationsApi", () => ({
    notificationsApi: { getList: vi.fn(), markRead: vi.fn() },
}));
const createdAt = new Date(Date.now() - 120_000).toISOString();
const notice = {
    id: "n1",
    type: "like",
    actor: { id: "u1", username: "sashaa" },
    postId: "p1",
    postImage: "data:image/png;base64,AA==",
    createdAt,
    isRead: false,
};
function renderDrawer(onClose = vi.fn()) {
    return render(
        <MemoryRouter>
            <Routes>
                <Route path="/" element={<NotificationsDrawer onClose={onClose} />} />
                <Route path="/posts/:postId" element={<p>Post page</p>} />
                <Route path="/profile/:userId" element={<p>Profile page</p>} />
            </Routes>
        </MemoryRouter>,
    );
}
function response(notifications, hasMore = false) {
    return { data: { notifications }, meta: { hasMore } };
}

describe("NotificationsDrawer", () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });
    it("renders real events, shared relative time and follows a post after marking read", async () => {
        notificationsApi.getList.mockResolvedValue(response([notice]));
        notificationsApi.markRead.mockResolvedValue({ notification: { ...notice, isRead: true } });
        const close = vi.fn();
        renderDrawer(close);
        expect(await screen.findByText("New")).toBeTruthy();
        expect(screen.getByText("sashaa")).toBeTruthy();
        expect(screen.getByText(formatRelativeTime(createdAt))).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Open related post" }));
        expect(await screen.findByText("Post page")).toBeTruthy();
        expect(notificationsApi.markRead).toHaveBeenCalledWith("n1", "test-token");
        expect(close).toHaveBeenCalledTimes(1);
    });
    it("shows empty state and retries a failed request", async () => {
        notificationsApi.getList
            .mockRejectedValueOnce(new Error("Network error"))
            .mockResolvedValueOnce(response([]));
        renderDrawer();
        expect(await screen.findByRole("alert")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
        expect(await screen.findByText("No notifications yet.")).toBeTruthy();
    });
    it("removes a cancelled reaction when the window regains focus", async () => {
        notificationsApi.getList
            .mockResolvedValueOnce(response([notice]))
            .mockResolvedValueOnce(response([]));
        renderDrawer();
        expect(await screen.findByText("sashaa")).toBeTruthy();
        fireEvent.focus(window);
        expect(await screen.findByText("No notifications yet.")).toBeTruthy();
        expect(screen.queryByText("sashaa")).toBeNull();
    });
    it("refreshes the drawer if a notification was removed before opening it", async () => {
        notificationsApi.getList
            .mockResolvedValueOnce(response([notice]))
            .mockResolvedValueOnce(response([]));
        notificationsApi.markRead.mockRejectedValue(
            Object.assign(new Error("Notification not found"), { code: "NOTIFICATION_NOT_FOUND" }),
        );
        renderDrawer();
        fireEvent.click(await screen.findByRole("button", { name: "Open related post" }));
        expect(await screen.findByText("No notifications yet.")).toBeTruthy();
        expect(screen.queryByText("Post page")).toBeNull();
    });
    it("loads more, groups read events and opens follower profile without invented thumbnails", async () => {
        notificationsApi.getList
            .mockResolvedValueOnce(response([notice], true))
            .mockResolvedValueOnce(
                response([
                    {
                        ...notice,
                        id: "n2",
                        type: "follow",
                        actor: { id: "u2", username: "alex" },
                        postId: null,
                        postImage: null,
                        isRead: true,
                    },
                ]),
            );
        renderDrawer();
        fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
        expect(await screen.findByText("Earlier")).toBeTruthy();
        expect(screen.getAllByRole("button", { name: "Open related post" })).toHaveLength(1);
        await waitFor(() => expect(notificationsApi.getList).toHaveBeenCalledWith(2, "test-token"));
        fireEvent.click(screen.getByRole("button", { name: "Open profile of alex" }));
        expect(await screen.findByText("Profile page")).toBeTruthy();
        expect(notificationsApi.markRead).not.toHaveBeenCalled();
    });
});
