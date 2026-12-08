import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";

const mocks = vi.hoisted(() => ({
    token: null,
    setSession: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
}));
vi.mock("../../src/hooks/useAuth", () => ({
    useAuth: () => ({ token: mocks.token, setSession: mocks.setSession }),
}));
vi.mock("../../src/api/authApi", () => ({
    authApi: { login: mocks.login, register: mocks.register },
}));

import { LoginPage } from "../../src/pages/LoginPage";
import { RegisterPage } from "../../src/pages/RegisterPage";

function show(element) {
    return render(<MemoryRouter>{element}</MemoryRouter>);
}

describe("Auth Figma screens", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.token = null;
    });
    it("shows the desktop Login composition and separate signup link", () => {
        show(<LoginPage />);
        expect(screen.getByRole("heading", { name: "Log in to ICHgram" })).toBeTruthy();
        expect(screen.getByPlaceholderText("Username, or email")).toBeTruthy();
        expect(screen.getByPlaceholderText("Password")).toBeTruthy();
        expect(screen.getByText("OR")).toBeTruthy();
        expect(screen.getByRole("link", { name: "Sign up" }).getAttribute("href")).toBe(
            "/register",
        );
    });
    it("logs in with the existing backend contract without changing session semantics", async () => {
        const user = { id: "u-1", username: "demo" };
        mocks.login.mockResolvedValue({ user, token: "jwt-1" });
        show(<LoginPage />);
        fireEvent.change(screen.getByPlaceholderText("Username, or email"), {
            target: { value: "demo" },
        });
        fireEvent.change(screen.getByPlaceholderText("Password"), {
            target: { value: "password123" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Log in" }));
        await waitFor(() =>
            expect(mocks.login).toHaveBeenCalledWith({
                identifier: "demo",
                password: "password123",
            }),
        );
        expect(mocks.setSession).toHaveBeenCalledWith(user, "jwt-1");
    });
    it("shows Register fields and the Figma legal text without dummy policy URLs", () => {
        show(<RegisterPage />);
        for (const placeholder of ["Email", "Full Name", "Username", "Password"]) {
            expect(screen.getByPlaceholderText(placeholder)).toBeTruthy();
        }
        expect(screen.getByText(/By signing up, you agree to our/)).toBeTruthy();
        expect(screen.getByRole("link", { name: "Log in" }).getAttribute("href")).toBe("/login");
        expect(screen.queryByRole("link", { name: "Privacy Policy" })).toBeNull();
    });
    it("registers a new user with existing API fields and stores the session", async () => {
        const user = { id: "u-2", username: "newuser" };
        mocks.register.mockResolvedValue({ user, token: "jwt-2" });
        show(<RegisterPage />);
        fireEvent.change(screen.getByPlaceholderText("Email"), {
            target: { value: "new@example.com" },
        });
        fireEvent.change(screen.getByPlaceholderText("Full Name"), {
            target: { value: "New User" },
        });
        fireEvent.change(screen.getByPlaceholderText("Username"), { target: { value: "newuser" } });
        fireEvent.change(screen.getByPlaceholderText("Password"), {
            target: { value: "password123" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
        await waitFor(() =>
            expect(mocks.register).toHaveBeenCalledWith({
                email: "new@example.com",
                fullName: "New User",
                username: "newuser",
                password: "password123",
            }),
        );
        expect(mocks.setSession).toHaveBeenCalledWith(user, "jwt-2");
    });
});
