import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithStore as render } from "../helpers/renderWithStore";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ token: null, user: null }));
vi.mock("../../src/hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("../../src/hooks/useUnreadMessages", () => ({ useUnreadMessages: () => 0 }));
vi.mock("../../src/pages/HomePage", () => ({ HomePage: () => <h1>Home test page</h1> }));
vi.mock("../../src/pages/LoginPage", () => ({ LoginPage: () => <h1>Login test page</h1> }));
vi.mock("../../src/components/search/SearchDrawer", () => ({
    SearchDrawer: () => <p>Search test panel</p>,
}));

import { AppRouter } from "../../src/app/AppRouter";
import authPhones from "../../src/assets/images/auth-phones.png";

function show(path) {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <AppRouter />
        </MemoryRouter>,
    );
}

function signIn() {
    auth.token = "test-access-token";
    auth.user = { id: "test-user", username: "demo" };
}

/** Проверяем настоящий роутер и оболочку, не обращаясь к серверу. */
describe("404 routes", () => {
    beforeEach(() => {
        auth.token = null;
        auth.user = null;
    });

    it("shows the Figma content and shared navigation to an authenticated user", () => {
        signIn();
        const { container } = show("/missing/deep/path");
        expect(
            screen.getByRole("heading", { name: "Oops! Page Not Found (404 Error)" }),
        ).toBeTruthy();
        expect(screen.getByText(/please double-check the spelling/)).toBeTruthy();
        expect(screen.getByText(/it may be outdated or broken/)).toBeTruthy();
        expect(container.querySelector("main img")?.getAttribute("src")).toBe(authPhones);
        expect(screen.getByLabelText("Primary navigation")).toBeTruthy();
        expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeTruthy();
        expect(screen.getByRole("navigation", { name: "Footer navigation" })).toBeTruthy();
        expect(screen.queryByRole("link", { name: "Back to login" })).toBeNull();
    });

    it("uses the shared footer actions and returns home without reloading", () => {
        signIn();
        show("/missing");
        const footer = within(screen.getByRole("navigation", { name: "Footer navigation" }));
        fireEvent.click(footer.getByRole("button", { name: "Search" }));
        expect(screen.getByText("Search test panel")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
        fireEvent.click(footer.getByRole("link", { name: "Home" }));
        expect(screen.getByRole("heading", { name: "Home test page" })).toBeTruthy();
        expect(screen.queryByRole("heading", { name: /404 Error/ })).toBeNull();
    });

    it("shows public 404 to a guest without protected navigation", () => {
        show("/missing");
        expect(screen.getByRole("heading", { name: /404 Error/ })).toBeTruthy();
        expect(screen.queryByLabelText("Primary navigation")).toBeNull();
        expect(screen.queryByRole("navigation", { name: "Footer navigation" })).toBeNull();
        fireEvent.click(screen.getByRole("link", { name: "Back to login" }));
        expect(screen.getByRole("heading", { name: "Login test page" })).toBeTruthy();
    });

    it("still protects existing private routes for guests", () => {
        show("/");
        expect(screen.getByRole("heading", { name: "Login test page" })).toBeTruthy();
        expect(screen.queryByRole("heading", { name: /404 Error/ })).toBeNull();
    });
});
