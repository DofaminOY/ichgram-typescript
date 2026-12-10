import { act, screen, waitFor } from "@testing-library/react";
import { renderWithStore as render } from "../helpers/renderWithStore";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    history: vi.fn(),
    dialogs: vi.fn(),
    listeners: new Map(),
}));
vi.mock("../../src/hooks/useAuth", () => ({
    useAuth: () => ({ token: "token", user: { id: "me" } }),
}));
vi.mock("../../src/hooks/useReadMessages", () => ({ useReadMessages: () => {} }));
vi.mock("../../src/api/messagesApi", () => ({
    messagesApi: { getHistory: mocks.history, getConversations: mocks.dialogs },
}));
vi.mock("../../src/lib/socketClient", () => ({
    connectChat: () => ({
        connected: true,
        on: (name, fn) => mocks.listeners.set(name, fn),
        off: (name) => mocks.listeners.delete(name),
    }),
    releaseChat: () => {},
    MESSAGES_READ_EVENT: "ichgram:messages-read",
}));
import { MessagesPage } from "../../src/pages/MessagesPage";

const peer = { id: "peer", username: "alice" };
const message = (id, text) => ({
    id,
    senderId: "peer",
    recipientId: "me",
    text,
    createdAt: new Date().toISOString(),
});
const old = message("old", "Old private message");
const fresh = message("fresh", "New visible message");

describe("conversation deletion synchronizes the open chat", () => {
    it("does not resurrect a stale history response and shows only subsequent messages", async () => {
        mocks.listeners.clear();
        mocks.dialogs.mockResolvedValue({ conversations: [] });
        mocks.history.mockResolvedValue({ user: peer, messages: [old] });
        const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
        try {
            render(
                <MemoryRouter initialEntries={["/messages/peer"]}>
                    <Routes>
                        <Route path="/messages/:userId" element={<MessagesPage />} />
                    </Routes>
                </MemoryRouter>,
            );
            expect(await screen.findByText(old.text)).toBeTruthy();
            let resolveOld;
            mocks.history.mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        resolveOld = resolve;
                    }),
            );
            act(() => window.dispatchEvent(new Event("focus")));
            await waitFor(() => expect(resolveOld).toBeTypeOf("function"));
            mocks.history.mockResolvedValue({ user: peer, messages: [] });
            act(() => mocks.listeners.get("conversationDeleted")({ peerId: "peer" }));
            await waitFor(() => expect(screen.queryByText(old.text)).toBeNull());
            await act(async () => resolveOld({ user: peer, messages: [old] }));
            expect(screen.queryByText(old.text)).toBeNull();
            mocks.history.mockResolvedValue({ user: peer, messages: [fresh] });
            act(() => mocks.listeners.get("receiveMessage")(fresh));
            expect(await screen.findByText(fresh.text)).toBeTruthy();
            expect(screen.queryByText(old.text)).toBeNull();
        } finally {
            visibility.mockRestore();
        }
    });
});
