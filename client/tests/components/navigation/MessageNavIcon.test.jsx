import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
vi.mock("../../../src/hooks/useAuth", () => ({ useAuth: () => ({ user: { username: "demo" } }) }));
import { Sidebar } from "../../../src/components/navigation/Sidebar";
import { MobileNavigation } from "../../../src/components/navigation/MobileNavigation";

function Navigation({ count }) {
    return (
        <MemoryRouter initialEntries={["/messages"]}>
            <Sidebar unreadCount={count} />
            <MobileNavigation unreadCount={count} />
        </MemoryRouter>
    );
}

describe("unread message badge", () => {
    it("shows the same total on both navs, preserves icons and hides at zero", () => {
        const { rerender } = render(<Navigation count={5} />);
        const sidebar = screen.getByLabelText("Primary navigation");
        const mobile = screen.getByRole("navigation", { name: "Mobile navigation" });
        for (const nav of [sidebar, mobile]) {
            const link = within(nav).getByRole("link", { name: "Messages, 5 unread" });
            expect(link.querySelector('[data-icon="messages-filled"]')).not.toBeNull();
            expect(link.querySelector("[data-unread-badge]")?.textContent).toBe("5");
        }
        rerender(<Navigation count={0} />);
        for (const nav of [sidebar, mobile]) {
            expect(
                within(nav)
                    .getByRole("link", { name: "Messages" })
                    .querySelector("[data-unread-badge]"),
            ).toBeNull();
        }
    });
    it("caps only the visual number, retaining the actual accessible total", () => {
        render(<Navigation count={123} />);
        const links = screen.getAllByRole("link", { name: "Messages, 123 unread" });
        expect(links).toHaveLength(2);
        for (const link of links)
            expect(link.querySelector("[data-unread-badge]")?.textContent).toBe("99+");
    });
});
