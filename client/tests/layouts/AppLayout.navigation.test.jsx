import { fireEvent, screen, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { renderWithStore } from "../helpers/renderWithStore";
import { AppLayout } from "../../src/layouts/AppLayout";

vi.mock("../../src/hooks/useAuth", () => ({
    useAuth: () => ({ token: "token", user: { id: "demo", username: "demo" } }),
}));
vi.mock("../../src/hooks/useUnreadMessages", () => ({ useUnreadMessages: () => 0 }));
vi.mock("../../src/hooks/useUnreadNotifications", () => ({
    useUnreadNotifications: () => ({ hasUnread: false, dismiss: () => {} }),
}));
vi.mock("../../src/components/notifications/NotificationsDrawer", () => ({
    NotificationsDrawer: () => <p>Notification test panel</p>,
}));
vi.mock("../../src/components/search/SearchDrawer", () => ({
    SearchDrawer: () => <p>Search test panel</p>,
}));
vi.mock("../../src/components/posts/PostEditorDialog", () => ({
    PostEditorDialog: () => <p>Create test panel</p>,
}));

// Используем настоящую оболочку, Redux и историю React Router.
function CurrentPage() {
    const location = useLocation();
    return (
        <>
            <p data-testid="current-path">
                {location.pathname}
                {location.search}
                {location.hash}
            </p>
            {location.pathname === "/messages" && (
                <Link to="/messages/123">Open test conversation</Link>
            )}
        </>
    );
}
function HistoryBack() {
    const navigate = useNavigate();
    return (
        <button type="button" onClick={() => navigate(-1)}>
            History back
        </button>
    );
}
function show(path) {
    return renderWithStore(
        <MemoryRouter initialEntries={["/previous", path]} initialIndex={1}>
            <HistoryBack />
            <Routes>
                <Route element={<AppLayout />}>
                    <Route path="*" element={<CurrentPage />} />
                </Route>
            </Routes>
        </MemoryRouter>,
    );
}
const sidebar = () => within(screen.getByLabelText("Primary navigation"));
const mobile = () => within(screen.getByRole("navigation", { name: "Mobile navigation" }));
const path = () => screen.getByTestId("current-path").textContent;
const notifications = () => screen.queryByRole("dialog", { name: "Notifications" });

describe("overlay navigation", () => {
    it.each([
        "/",
        "/explore",
        "/profile/me",
        "/posts/123",
        "/messages",
        "/messages/123?tab=chat#latest",
    ])(
        "opens and closes notifications without changing %s or adding a history entry",
        (initial) => {
            show(initial);
            const button = sidebar().getByRole("button", { name: "Notifications" });
            fireEvent.click(button);
            expect(path()).toBe(initial);
            expect(notifications()).not.toBeNull();
            expect(button.querySelector('[data-icon="heart-filled"]')).not.toBeNull();
            fireEvent.click(button);
            expect(path()).toBe(initial);
            expect(notifications()).toBeNull();
            expect(button.querySelector('[data-icon="heart"]')).not.toBeNull();
            fireEvent.click(screen.getByRole("button", { name: "History back" }));
            expect(path()).toBe("/previous");
        },
    );
    it("keeps Search and Notifications separate from Messages", () => {
        show("/explore");
        fireEvent.click(sidebar().getByRole("button", { name: "Search" }));
        expect(screen.getByRole("dialog", { name: "Search" })).not.toBeNull();
        fireEvent.click(sidebar().getByRole("button", { name: "Notifications" }));
        expect(screen.queryByRole("dialog", { name: "Search" })).toBeNull();
        expect(notifications()).not.toBeNull();
        expect(path()).toBe("/explore");
        fireEvent.click(sidebar().getByRole("link", { name: "Messages" }));
        expect(notifications()).toBeNull();
        expect(path()).toBe("/messages");
    });
    it("keeps the selected conversation after Messages -> Notifications -> Notifications", () => {
        show("/");
        fireEvent.click(sidebar().getByRole("link", { name: "Messages" }));
        expect(path()).toBe("/messages");
        const heart = sidebar().getByRole("button", { name: "Notifications" });
        fireEvent.click(heart);
        expect(path()).toBe("/messages");
        expect(notifications()).not.toBeNull();
        fireEvent.click(heart);
        expect(notifications()).toBeNull();
        expect(path()).toBe("/messages");
        fireEvent.click(screen.getByRole("link", { name: "Open test conversation" }));
        expect(path()).toBe("/messages/123");
        fireEvent.click(heart);
        expect(path()).toBe("/messages/123");
        expect(notifications()).not.toBeNull();
        fireEvent.click(heart);
        expect(notifications()).toBeNull();
        expect(path()).toBe("/messages/123");
        expect(
            sidebar()
                .getByRole("link", { name: "Messages" })
                .querySelector('[data-icon="messages-filled"]'),
        ).not.toBeNull();
    });
    it("supports mobile actions, close button, backdrop and Escape without navigation", () => {
        show("/profile/me");
        fireEvent.click(mobile().getByRole("button", { name: "Notifications" }));
        expect(notifications()).not.toBeNull();
        fireEvent.click(
            within(notifications()).getByRole("button", { name: "Close notifications" }),
        );
        expect(notifications()).toBeNull();
        fireEvent.click(sidebar().getByRole("button", { name: "Notifications" }));
        fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
        expect(notifications()).toBeNull();
        fireEvent.click(sidebar().getByRole("button", { name: "Notifications" }));
        fireEvent.keyDown(window, { key: "Escape" });
        expect(notifications()).toBeNull();
        expect(path()).toBe("/profile/me");
    });
});
