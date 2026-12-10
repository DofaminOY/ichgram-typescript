import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Sidebar } from "../../../src/components/navigation/Sidebar";
import { MobileNavigation } from "../../../src/components/navigation/MobileNavigation";

vi.mock("../../../src/hooks/useAuth", () => ({ useAuth: () => ({ user: { username: "demo" } }) }));

function Navigation({ unread, open = false }) {
    const props = { hasUnreadNotifications: unread, activeOverlay: open ? "notifications" : null };
    return (
        <MemoryRouter>
            <Sidebar {...props} />
            <MobileNavigation {...props} />
        </MemoryRouter>
    );
}

describe("notification dot", () => {
    it("switches the active heart and keeps the unread dot independent", () => {
        const { rerender } = render(<Navigation unread />);
        const navs = [
            screen.getByLabelText("Primary navigation"),
            screen.getByRole("navigation", { name: "Mobile navigation" }),
        ];
        for (const nav of navs) {
            const button = within(nav).getByRole("button", { name: "Notifications, unread" });
            expect(button.querySelector('[data-icon="heart"]')).not.toBeNull();
            expect(button.querySelector("[data-notification-dot]")).not.toBeNull();
        }
        rerender(<Navigation unread open />);
        for (const nav of navs) {
            const button = within(nav).getByRole("button", { name: "Notifications" });
            expect(button.querySelector('[data-icon="heart-filled"]')).not.toBeNull();
            expect(button.querySelector('[data-icon="heart"]')).toBeNull();
            expect(button.querySelector("[data-notification-dot]")).toBeNull();
        }
        rerender(<Navigation unread={false} />);
        expect(screen.getAllByRole("button", { name: "Notifications" })).toHaveLength(2);
        rerender(<Navigation unread />);
        expect(screen.getAllByRole("button", { name: "Notifications, unread" })).toHaveLength(2);
    });
});
