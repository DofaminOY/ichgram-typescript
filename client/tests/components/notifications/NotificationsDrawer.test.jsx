import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithStore as render } from "../../helpers/renderWithStore";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsDrawer } from "../../../src/components/notifications/NotificationsDrawer";
import { notificationsApi } from "../../../src/api/notificationsApi";
import { formatRelativeTime } from "../../../src/lib/formatRelativeTime";

vi.mock("../../../src/hooks/useAuth", () => ({ useAuth: () => ({ token: "test-token" }) }));
vi.mock("../../../src/api/notificationsApi", () => ({
    notificationsApi: { getList: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() },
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
        notificationsApi.markRead.mockResolvedValue({});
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
    it("marks loaded events read while keeping New until the next opening", async () => {
        let saved = false;
        notificationsApi.getList.mockImplementation(async () =>
            response([{ ...notice, isRead: saved }]),
        );
        notificationsApi.markRead.mockImplementation(async () => {
            saved = true;
        });
        const first = renderDrawer();
        expect(await screen.findByText("New")).toBeTruthy();
        await waitFor(() => expect(saved).toBe(true));
        expect(screen.queryByText("Earlier")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
        await waitFor(() => expect(notificationsApi.getList).toHaveBeenCalledTimes(2));
        await screen.findByRole("button", { name: "Refresh" });
        expect(screen.getByText("New")).toBeTruthy();
        first.unmount();
        renderDrawer();
        expect(await screen.findByText("Earlier")).toBeTruthy();
        expect(screen.queryByText("New")).toBeNull();
        expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
    });
    it("keeps mixed groups on first opening and shows only genuinely new events next time", async () => {
        const records = [
            { ...notice },
            { ...notice, id: "n2", actor: { id: "u2", username: "older" }, isRead: true },
        ];
        notificationsApi.getList.mockImplementation(async () =>
            response(records.map((item) => ({ ...item }))),
        );
        notificationsApi.markRead.mockImplementation(async (id) => {
            const item = records.find((entry) => entry.id === id);
            item.isRead = true;
        });
        const first = renderDrawer();
        const newGroup = await screen.findByRole("region", { name: "New" });
        expect(within(newGroup).getByText("sashaa")).toBeTruthy();
        expect(
            within(screen.getByRole("region", { name: "Earlier" })).getByText("older"),
        ).toBeTruthy();
        await waitFor(() => expect(records.every((item) => item.isRead)).toBe(true));
        first.unmount();

        const second = renderDrawer();
        const allEarlier = await screen.findByRole("region", { name: "Earlier" });
        expect(within(allEarlier).getByText("sashaa")).toBeTruthy();
        expect(within(allEarlier).getByText("older")).toBeTruthy();
        expect(screen.queryByRole("region", { name: "New" })).toBeNull();
        second.unmount();

        records.unshift({ ...notice, id: "n3", actor: { id: "u3", username: "newcomer" } });
        renderDrawer();
        const nextNew = await screen.findByRole("region", { name: "New" });
        expect(within(nextNew).getByText("newcomer")).toBeTruthy();
        expect(within(nextNew).queryByText("sashaa")).toBeNull();
        expect(
            within(screen.getByRole("region", { name: "Earlier" })).getByText("sashaa"),
        ).toBeTruthy();
        await waitFor(() => expect(notificationsApi.markRead).toHaveBeenCalledTimes(2));
    });
    it("marks unloaded older pages on opening, but preserves new activity after the boundary", async () => {
        let before = new Date(Date.now() - 1000).toISOString();
        let readAt = new Date().toISOString();
        const records = Array.from({ length: 10 }, (_, i) => ({
            ...notice,
            id: `batch-${i}`,
            actor: { id: `u${i}`, username: `actor${i}` },
        }));
        notificationsApi.getList.mockImplementation(async (page) => ({
            data: {
                notifications: records.slice((page - 1) * 8, page * 8).map((item) => ({ ...item })),
                readThrough: before,
            },
            meta: { hasMore: page * 8 < records.length },
        }));
        notificationsApi.markAllRead.mockImplementation(async (cutoff) => {
            let count = 0;
            for (const item of records) {
                if (!item.isRead && item.createdAt <= cutoff) {
                    Object.assign(item, { isRead: true, readAt });
                    count++;
                }
            }
            return { count, readAt };
        });
        const first = renderDrawer();
        expect(await screen.findByText("New")).toBeTruthy();
        await waitFor(() => expect(records.every((item) => item.isRead)).toBe(true));
        expect(notificationsApi.markAllRead).toHaveBeenCalledWith(before, "test-token");
        expect(notificationsApi.markRead).not.toHaveBeenCalled();
        expect(screen.getByText("New")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Load more" }));
        expect(
            await within(await screen.findByRole("region", { name: "New" })).findByText("actor9"),
        ).toBeTruthy();
        first.unmount();
        records.unshift({
            ...notice,
            id: "later",
            createdAt: new Date().toISOString(),
            actor: { id: "later", username: "newcomer" },
        });
        before = new Date(Date.now() + 1).toISOString();
        readAt = new Date(Date.now() + 2).toISOString();
        renderDrawer();
        expect(
            within(await screen.findByRole("region", { name: "New" })).getByText("newcomer"),
        ).toBeTruthy();
        expect(
            within(screen.getByRole("region", { name: "Earlier" })).getByText("actor0"),
        ).toBeTruthy();
        await waitFor(() => expect(notificationsApi.markAllRead).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(records[0].isRead).toBe(true));
        expect(notificationsApi.markRead).not.toHaveBeenCalled();
    });
    it("marks every loaded page without moving events until reopening", async () => {
        const records = [
            notice,
            { ...notice, id: "n2", actor: { id: "u2", username: "alex" } },
        ].map((item) => ({ ...item }));
        notificationsApi.getList.mockImplementation(async (page) =>
            response([{ ...records[page - 1] }], page === 1),
        );
        notificationsApi.markRead.mockImplementation(async (id) => {
            records.find((item) => item.id === id).isRead = true;
        });
        const first = renderDrawer();
        fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
        await waitFor(() => expect(records.every((item) => item.isRead)).toBe(true));
        expect(within(screen.getByRole("region", { name: "New" })).getByText("alex")).toBeTruthy();
        expect(screen.queryByRole("region", { name: "Earlier" })).toBeNull();
        first.unmount();
        renderDrawer();
        fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
        expect(await screen.findByText("alex")).toBeTruthy();
        expect(
            within(screen.getByRole("region", { name: "Earlier" })).getByText("sashaa"),
        ).toBeTruthy();
        expect(screen.queryByRole("region", { name: "New" })).toBeNull();
        expect(notificationsApi.markRead).toHaveBeenCalledTimes(2);
    });
    it("waits for pending read requests on immediate reopen", async () => {
        let saved = false;
        let finishRead;
        notificationsApi.getList.mockImplementation(async () =>
            response([{ ...notice, isRead: saved }]),
        );
        notificationsApi.markRead.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finishRead = () => {
                        saved = true;
                        resolve({});
                    };
                }),
        );
        const first = renderDrawer();
        expect(await screen.findByText("New")).toBeTruthy();
        await waitFor(() => expect(finishRead).toBeTypeOf("function"));
        first.unmount();
        renderDrawer();
        expect(notificationsApi.getList).toHaveBeenCalledTimes(1);
        await act(async () => finishRead());
        expect(await screen.findByText("Earlier")).toBeTruthy();
        expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
    });
    it("does not mark unloaded pages or previously read events", async () => {
        notificationsApi.getList.mockResolvedValue(
            response([notice, { ...notice, id: "n2", isRead: true }], true),
        );
        renderDrawer();
        expect(await screen.findByText("New")).toBeTruthy();
        expect(screen.getByText("Earlier")).toBeTruthy();
        await waitFor(() => expect(notificationsApi.markRead).toHaveBeenCalledTimes(1));
        expect(notificationsApi.markRead).toHaveBeenCalledWith("n1", "test-token");
        expect(notificationsApi.getList).toHaveBeenCalledTimes(1);
    });
    it("reports failed read saving and retries on refresh", async () => {
        notificationsApi.getList.mockResolvedValue(response([notice]));
        notificationsApi.markRead
            .mockRejectedValueOnce(new Error("Read save failed"))
            .mockResolvedValueOnce({});
        renderDrawer();
        expect(await screen.findByText("Read save failed")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
        await waitFor(() => expect(notificationsApi.markRead).toHaveBeenCalledTimes(2));
        expect(screen.queryByText("Read save failed")).toBeNull();
        expect(screen.getByText("New")).toBeTruthy();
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
        expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
        expect(notificationsApi.markRead).toHaveBeenCalledWith("n1", "test-token");
    });
});
