import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    count: vi.fn(),
    mark: vi.fn(),
    markAll: vi.fn(),
    listeners: new Map(),
}));
vi.mock("../../src/api/notificationsApi", () => ({
    notificationsApi: {
        getUnreadCount: mocks.count,
        markRead: mocks.mark,
        markAllRead: mocks.markAll,
    },
}));
vi.mock("../../src/lib/socketClient", () => ({
    connectChat: () => ({
        on: (name, fn) => mocks.listeners.set(name, fn),
        off: (name) => mocks.listeners.delete(name),
    }),
    releaseChat: vi.fn(),
}));
import { useUnreadNotifications } from "../../src/hooks/useUnreadNotifications";
import { markAllReadOnce, markReadOnce } from "../../src/lib/notificationReads";

const props = { token: "token", id: "me", open: false };
const useBadge = ({ token, id, open }) => useUnreadNotifications(token, id, open);

describe("unread notifications", () => {
    beforeEach(() => {
        mocks.count.mockReset();
        mocks.mark.mockReset();
        mocks.markAll.mockReset();
        mocks.listeners.clear();
    });
    it("hides on open, waits for pending read when closing, and shows again on new activity", async () => {
        mocks.count.mockResolvedValue({ count: 3 });
        const { result, rerender } = renderHook(useBadge, { initialProps: props });
        await waitFor(() => expect(result.current.hasUnread).toBe(true));
        act(() => result.current.dismiss());
        rerender({ ...props, open: true });
        expect(result.current.hasUnread).toBe(false);
        let finish;
        mocks.mark.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        const pending = markReadOnce("me", "n1", "token");
        await waitFor(() => expect(mocks.mark).toHaveBeenCalledTimes(1));
        mocks.count.mockResolvedValue({ count: 0 });
        rerender(props);
        expect(result.current.hasUnread).toBe(false);
        expect(mocks.count).toHaveBeenCalledTimes(1);
        await act(async () => {
            finish({});
            await pending;
        });
        await waitFor(() => expect(mocks.count).toHaveBeenCalledTimes(2));
        expect(result.current.hasUnread).toBe(false);
        mocks.count.mockResolvedValue({ count: 1 });
        act(() => {
            void mocks.listeners.get("notificationsChanged")();
        });
        await waitFor(() => expect(result.current.hasUnread).toBe(true));
    });
    it("waits for bulk reading before restoring the badge, then reacts to genuinely new events", async () => {
        mocks.count.mockResolvedValue({ count: 12 });
        const { result, rerender } = renderHook(useBadge, { initialProps: props });
        await waitFor(() => expect(result.current.hasUnread).toBe(true));
        act(() => result.current.dismiss());
        rerender({ ...props, open: true });
        let finish;
        mocks.markAll.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        const pending = markAllReadOnce("me", "2026-12-07T10:00:00.000Z", "token");
        await waitFor(() => expect(mocks.markAll).toHaveBeenCalledTimes(1));
        rerender(props);
        expect(result.current.hasUnread).toBe(false);
        expect(mocks.count).toHaveBeenCalledTimes(1);
        mocks.count.mockResolvedValue({ count: 0 });
        await act(async () => {
            finish({ count: 12 });
            await pending;
        });
        await waitFor(() => expect(mocks.count).toHaveBeenCalledTimes(2));
        expect(result.current.hasUnread).toBe(false);
        mocks.count.mockResolvedValue({ count: 1 });
        act(() => {
            void mocks.listeners.get("notificationsChanged")();
        });
        await waitFor(() => expect(result.current.hasUnread).toBe(true));
    });
    it("ignores a stale response after opening and after changing accounts", async () => {
        let finish;
        mocks.count.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        const { result, rerender } = renderHook(useBadge, { initialProps: props });
        await waitFor(() => expect(mocks.count).toHaveBeenCalledTimes(1));
        act(() => result.current.dismiss());
        rerender({ ...props, open: true });
        await act(async () => finish({ count: 9 }));
        expect(result.current.hasUnread).toBe(false);
        mocks.count.mockResolvedValue({ count: 0 });
        rerender({ token: "other-token", id: "other", open: false });
        await waitFor(() => expect(mocks.count).toHaveBeenCalledTimes(2));
        expect(result.current.hasUnread).toBe(false);
    });
});
