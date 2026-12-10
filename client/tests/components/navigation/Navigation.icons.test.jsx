import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

const clearSession = vi.hoisted(() => vi.fn());
vi.mock("../../../src/hooks/useAuth", () => ({
    useAuth: () => ({ user: { username: "demo", profileImage: null }, clearSession }),
}));
import logo from "../../../src/assets/brand/ichgram-logo.webp";
import { Sidebar } from "../../../src/components/navigation/Sidebar";
import { MobileNavigation } from "../../../src/components/navigation/MobileNavigation";

function actions() {
    return { onSearch: vi.fn(), onNotifications: vi.fn(), onCreate: vi.fn() };
}

describe("Figma icon navigation", () => {
    it("keeps Sidebar routes, accessible names and button handlers", () => {
        const props = actions();
        const { container } = render(
            <MemoryRouter initialEntries={["/explore"]}>
                <Sidebar {...props} />
            </MemoryRouter>,
        );
        expect(container.querySelector('[data-icon="explore-filled"]')).not.toBeNull();
        expect(container.querySelector('[data-icon="home"]')).not.toBeNull();
        expect(screen.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe(
            "/profile/me",
        );
        fireEvent.click(screen.getByRole("button", { name: "Search" }));
        fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
        fireEvent.click(screen.getByRole("button", { name: "Create post" }));
        expect(props.onSearch).toHaveBeenCalledTimes(1);
        expect(props.onNotifications).toHaveBeenCalledTimes(1);
        expect(props.onCreate).toHaveBeenCalledTimes(1);
    });
    it("keeps mobile navigation accessible while showing only SVGs", () => {
        const props = actions();
        const { container } = render(
            <MemoryRouter initialEntries={["/"]}>
                <MobileNavigation {...props} />
            </MemoryRouter>,
        );
        expect(container.querySelector('[data-icon="home-filled"]')).not.toBeNull();
        expect(screen.getByRole("link", { name: "Messages" }).getAttribute("href")).toBe(
            "/messages",
        );
        fireEvent.click(screen.getByRole("button", { name: "Search" }));
        expect(props.onSearch).toHaveBeenCalledTimes(1);
    });
    it("uses the Figma brand and active message and search assets and active notification heart", () => {
        const props = actions();
        const { container, rerender } = render(
            <MemoryRouter initialEntries={["/messages"]}>
                <Sidebar {...props} />
            </MemoryRouter>,
        );
        expect(screen.getByRole("img", { name: "ICHgram" }).getAttribute("src")).toBe(logo);
        expect(container.querySelector('img[data-icon="messages-filled"]')).not.toBeNull();
        expect(screen.getByText("Messages")).toBeTruthy();
        rerender(
            <MemoryRouter>
                <Sidebar {...props} activeOverlay="search" />
            </MemoryRouter>,
        );
        expect(container.querySelector('[data-icon="search-filled"]')).not.toBeNull();
        expect(screen.getByRole("button", { name: "Search" }).getAttribute("aria-expanded")).toBe(
            "true",
        );
        rerender(
            <MemoryRouter>
                <Sidebar {...props} activeOverlay="notifications" />
            </MemoryRouter>,
        );
        expect(container.querySelector('[data-icon="heart-filled"]')).not.toBeNull();
        expect(screen.getByText("Notifications")).toBeTruthy();
    });
    it("preserves active mobile icons and accessible button names", () => {
        const { container, rerender } = render(
            <MemoryRouter initialEntries={["/messages"]}>
                <MobileNavigation {...actions()} />
            </MemoryRouter>,
        );
        expect(container.querySelector('img[data-icon="messages-filled"]')).not.toBeNull();
        rerender(
            <MemoryRouter>
                <MobileNavigation {...actions()} activeOverlay="search" />
            </MemoryRouter>,
        );
        expect(container.querySelector('[data-icon="search-filled"]')).not.toBeNull();
        rerender(
            <MemoryRouter>
                <MobileNavigation {...actions()} activeOverlay="notifications" />
            </MemoryRouter>,
        );
        expect(container.querySelector('[data-icon="heart-filled"]')).not.toBeNull();
        expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy();
    });
    it("places Log out directly after Profile without adding an eighth mobile item", () => {
        const { container } = render(
            <MemoryRouter>
                <Sidebar {...actions()} />
                <MobileNavigation {...actions()} />
            </MemoryRouter>,
        );
        const sidebar = screen.getByLabelText("Primary navigation");
        const profile = sidebar.querySelector('a[aria-label="Profile"]');
        const logout = sidebar.querySelector('button[aria-label="Log out"]');
        expect(profile.nextElementSibling.contains(logout)).toBe(true);
        expect(
            container.querySelector(
                'nav[aria-label="Mobile navigation"] button[aria-label="Log out"]',
            ),
        ).toBeNull();
    });
});
