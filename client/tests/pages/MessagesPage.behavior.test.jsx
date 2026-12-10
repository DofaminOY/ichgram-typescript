import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithStore as render } from "../helpers/renderWithStore";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    history: vi.fn(),
    dialogs: vi.fn(),
    search: vi.fn(),
    send: vi.fn(),
    emit: vi.fn(),
    release: vi.fn(),
    listeners: new Map(),
    connected: true,
}));
vi.mock("../../src/hooks/useAuth", () => ({
    useAuth: () => ({ token: "token", user: { id: "me" } }),
}));
vi.mock("../../src/hooks/useReadMessages", () => ({ useReadMessages: () => {} }));
vi.mock("../../src/api/messagesApi", () => ({
    messagesApi: {
        getHistory: mocks.history,
        getConversations: mocks.dialogs,
        searchUsers: mocks.search,
        send: mocks.send,
    },
}));
vi.mock("../../src/lib/socketClient", () => ({
    connectChat: () => ({
        get connected() {
            return mocks.connected;
        },
        on: (name, fn) => mocks.listeners.set(name, fn),
        off: (name, fn) => {
            if (mocks.listeners.get(name) === fn) mocks.listeners.delete(name);
        },
        timeout: () => ({ emit: mocks.emit }),
    }),
    releaseChat: mocks.release,
    MESSAGES_READ_EVENT: "ichgram:messages-read",
}));
import { MessagesPage } from "../../src/pages/MessagesPage";

const peer = { id: "peer", username: "alice" };
const message = (id, day) => ({
    id,
    senderId: "peer",
    recipientId: "me",
    text: `message ${id}`,
    createdAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
});
function openChat(path = "/messages/peer") {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/messages" element={<MessagesPage />} />
                <Route path="/messages/:userId" element={<MessagesPage />} />
            </Routes>
        </MemoryRouter>,
    );
}
async function submitMessage(text) {
    const composer = await screen.findByPlaceholderText("Message...");
    fireEvent.change(composer, { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    return composer;
}

describe("MessagesPage: поведение после разделения логики", () => {
    beforeEach(() => {
        mocks.listeners.clear();
        mocks.connected = true;
        for (const mock of [
            mocks.history,
            mocks.dialogs,
            mocks.search,
            mocks.send,
            mocks.emit,
            mocks.release,
        ]) {
            mock.mockReset();
        }
        mocks.dialogs.mockResolvedValue({ conversations: [] });
        mocks.history.mockResolvedValue({ user: peer, messages: [] });
        mocks.search.mockResolvedValue({ users: [] });
        mocks.send.mockResolvedValue({});
    });

    it("links the conversation profile to the current peer without replacing message actions", async () => {
        openChat();
        const summary = await screen.findByLabelText("Conversation profile");
        expect(summary.querySelector("a").getAttribute("href")).toBe("/profile/peer");
        expect(screen.getByRole("button", { name: "Conversation actions" })).toBeTruthy();
        expect(screen.getByPlaceholderText("Message...")).toBeTruthy();
    });

    it("uses existing participant photos without replacing the message text", async () => {
        mocks.history.mockResolvedValue({
            user: { ...peer, profileImage: "/api/media/avatars/peer.jpg" },
            messages: [message("avatar", 2)],
        });
        openChat();
        const list = await screen.findByRole("list", { name: "Conversation messages" });
        expect(list.querySelector("img").getAttribute("src")).toBe("/api/media/avatars/peer.jpg");
        expect(list.textContent).toContain("message avatar");
    });

    it("sends through Socket.IO on acknowledgment without a duplicate REST request", async () => {
        mocks.emit.mockImplementation((_event, _payload, ack) => ack(null, { ok: true }));
        openChat();
        const composer = await submitMessage("Hello");
        await waitFor(() => expect(composer.value).toBe(""));
        expect(mocks.emit).toHaveBeenCalledWith(
            "sendMessage",
            { recipientId: "peer", text: "Hello", clientMessageId: expect.any(String) },
            expect.any(Function),
        );
        expect(mocks.send).not.toHaveBeenCalled();
    });

    it("retries through REST with the same clientMessageId if socket acknowledgment fails", async () => {
        mocks.emit.mockImplementation((_event, _payload, ack) => ack(new Error("timeout")));
        openChat();
        const composer = await submitMessage("Retry");
        await waitFor(() => expect(composer.value).toBe(""));
        const payload = mocks.emit.mock.calls[0][1];
        expect(mocks.send).toHaveBeenCalledExactlyOnceWith(
            "peer",
            "Retry",
            payload.clientMessageId,
            "token",
        );
    });

    it("does not retry a server rejection and preserves the draft", async () => {
        mocks.emit.mockImplementation((_event, _payload, ack) =>
            ack(null, { ok: false, error: { message: "Message rejected" } }),
        );
        openChat();
        const composer = await submitMessage("Rejected draft");
        expect(await screen.findByText("Message rejected")).toBeTruthy();
        expect(composer.value).toBe("Rejected draft");
        expect(mocks.send).not.toHaveBeenCalled();
    });

    it("uses REST directly while disconnected", async () => {
        mocks.connected = false;
        openChat();
        const composer = await submitMessage("Offline socket");
        await waitFor(() => expect(composer.value).toBe(""));
        expect(mocks.emit).not.toHaveBeenCalled();
        expect(mocks.send).toHaveBeenCalledExactlyOnceWith(
            "peer",
            "Offline socket",
            expect.any(String),
            "token",
        );
    });

    it("merges older history without duplicates and preserves chronological order", async () => {
        const recent = Array.from({ length: 30 }, (_, i) => message(`recent-${i}`, i + 2));
        const older = message("oldest", 1);
        mocks.history.mockImplementation((_id, page) =>
            Promise.resolve({ user: peer, messages: page === 1 ? recent : [older, recent[0]] }),
        );
        openChat();
        fireEvent.click(await screen.findByRole("button", { name: "Load older messages" }));
        expect(await screen.findByText(older.text)).toBeTruthy();
        expect(mocks.history).toHaveBeenCalledWith("peer", 2, 30, "token");
        expect(screen.getAllByText(recent[0].text)).toHaveLength(1);
        const items = screen
            .getByRole("list", { name: "Conversation messages" })
            .querySelectorAll("li");
        expect(items).toHaveLength(31);
        expect(items[0].textContent).toContain(older.text);
        expect(screen.queryByRole("button", { name: "Load older messages" })).toBeNull();
    });

    it("discards an old contact search when a newer query has resolved", async () => {
        let resolveOld;
        mocks.search.mockImplementation((query) =>
            query === "old"
                ? new Promise((resolve) => {
                      resolveOld = resolve;
                  })
                : Promise.resolve({ users: [{ id: "new", username: "newperson" }] }),
        );
        openChat("/messages");
        const input = screen.getByPlaceholderText("Search people...");
        fireEvent.change(input, { target: { value: "old" } });
        await waitFor(() => expect(resolveOld).toBeTypeOf("function"));
        fireEvent.change(input, { target: { value: "new" } });
        expect(await screen.findByText("@newperson")).toBeTruthy();
        await act(async () => resolveOld({ users: [{ id: "old", username: "oldperson" }] }));
        expect(screen.queryByText("@oldperson")).toBeNull();
        expect(screen.getByText("@newperson")).toBeTruthy();
    });

    it("removes all socket listeners and releases its connection when leaving the page", async () => {
        const { unmount } = openChat();
        await screen.findByPlaceholderText("Message...");
        expect(mocks.listeners.has("receiveMessage")).toBe(true);
        expect(mocks.listeners.has("conversationDeleted")).toBe(true);
        unmount();
        expect(mocks.listeners.size).toBe(0);
        expect(mocks.release).toHaveBeenCalledExactlyOnceWith("token", expect.any(Object));
    });
});
