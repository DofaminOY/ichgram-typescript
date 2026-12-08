import { act, waitFor } from "@testing-library/react";
import { renderHookWithStore as renderHook } from "../helpers/renderWithStore";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    count: vi.fn(),
    mark: vi.fn(),
    listeners: new Map(),
    release: vi.fn(),
}));
vi.mock("../../src/api/messagesApi", () => ({
    messagesApi: { getUnreadCount: mocks.count, markRead: mocks.mark },
}));
vi.mock("../../src/lib/socketClient", () => ({
    connectChat: () => ({
        on: (name, fn) => mocks.listeners.set(name, fn),
        off: (name) => mocks.listeners.delete(name),
    }),
    releaseChat: mocks.release,
    MESSAGES_READ_EVENT: "ichgram:messages-read",
}));
import { useUnreadMessages } from "../../src/hooks/useUnreadMessages";
import { useReadMessages } from "../../src/hooks/useReadMessages";

describe("unread messages", () => {
    beforeEach(() => {
        mocks.count.mockReset();
        mocks.mark.mockReset();
        mocks.listeners.clear();
        mocks.release.mockClear();
    });
    it("uses authoritative counts on incoming messages and read events, ignoring outgoing messages", async () => {
        mocks.count.mockResolvedValue({ count: 5 });
        const { result, unmount, store } = renderHook(() => useUnreadMessages("token", "me"));
        await waitFor(() => expect(result.current).toBe(5));
        expect(store.getState().unreadMessages).toEqual({ userId: "me", count: 5 });
        act(() => mocks.listeners.get("receiveMessage")({ recipientId: "other" }));
        expect(mocks.count).toHaveBeenCalledTimes(1);
        mocks.count.mockResolvedValue({ count: 6 });
        act(() => mocks.listeners.get("receiveMessage")({ recipientId: "me" }));
        await waitFor(() => expect(result.current).toBe(6));
        mocks.count.mockResolvedValue({ count: 0 });
        await act(async () => {
            await mocks.listeners.get("messagesRead")();
        });
        await waitFor(() => expect(result.current).toBe(0));
        unmount();
        expect(mocks.release).toHaveBeenCalledTimes(1);
        expect(store.getState().unreadMessages.count).toBe(0);
    });
    it("discards an in-flight count when a newer event requires a fresh snapshot", async () => {
        let resolveFirst;
        mocks.count
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        resolveFirst = resolve;
                    }),
            )
            .mockResolvedValue({ count: 5 });
        const { result } = renderHook(() => useUnreadMessages("token", "me"));
        act(() => mocks.listeners.get("receiveMessage")({ recipientId: "me" }));
        act(() => mocks.listeners.get("receiveMessage")({ recipientId: "me" }));
        await act(async () => {
            resolveFirst({ count: 1 });
        });
        await waitFor(() => expect(result.current).toBe(5));
        expect(mocks.count).toHaveBeenCalledTimes(2);
    });
    it("does not leak an old user's count or accept late responses after account change", async () => {
        let resolveOld;
        mocks.count
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        resolveOld = resolve;
                    }),
            )
            .mockResolvedValue({ count: 2 });
        const { result, rerender } = renderHook(({ token, id }) => useUnreadMessages(token, id), {
            initialProps: { token: "one", id: "alice" },
        });
        rerender({ token: "two", id: "bob" });
        await waitFor(() => expect(result.current).toBe(2));
        await act(async () => resolveOld({ count: 99 }));
        expect(result.current).toBe(2);
        rerender({ token: null, id: null });
        expect(result.current).toBe(0);
    });
    it("marks only the visible loaded conversation through its latest incoming message", async () => {
        const focus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
        const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
        mocks.mark.mockResolvedValue({ marked: 2 });
        const { rerender } = renderHook(
            ({ enabled }) =>
                useReadMessages({
                    token: "token",
                    peerId: "peer",
                    throughMessageId: "latest",
                    enabled,
                }),
            { initialProps: { enabled: false } },
        );
        try {
            expect(mocks.mark).not.toHaveBeenCalled();
            rerender({ enabled: true });
            expect(mocks.mark).not.toHaveBeenCalled();
            focus.mockReturnValue(true);
            act(() => window.dispatchEvent(new Event("focus")));
            await waitFor(() => expect(mocks.mark).toHaveBeenCalledWith("peer", "latest", "token"));
        } finally {
            focus.mockRestore();
            visibility.mockRestore();
        }
    });
});
