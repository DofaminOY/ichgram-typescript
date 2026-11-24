import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../hooks/useAuth", () => ({
    useAuth: () => ({ user: { username: "demo", profileImage: null } }),
}));
import { Sidebar } from "./Sidebar";
import { MobileNavigation } from "./MobileNavigation";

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
});
