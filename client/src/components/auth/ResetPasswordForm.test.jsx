import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResetPasswordForm } from "./ResetPasswordForm";
import { authApi } from "../../api/authApi";

vi.mock("../../api/authApi", () => ({ authApi: { forgotPassword: vi.fn() } }));

function show() {
    return render(
        <MemoryRouter>
            <ResetPasswordForm />
        </MemoryRouter>,
    );
}

describe("Password recovery request", () => {
    beforeEach(() => vi.resetAllMocks());
    it("shows navigation and sends the entered identifier through the real API boundary", async () => {
        authApi.forgotPassword.mockResolvedValue({
            message: "If an account matches your details, you will receive a password reset link.",
        });
        show();
        expect(screen.getByRole("link", { name: "Back to login" }).getAttribute("href")).toBe(
            "/login",
        );
        expect(screen.getByRole("link", { name: "Create new account" }).getAttribute("href")).toBe(
            "/register",
        );
        const button = screen.getByRole("button", { name: "Reset your password" });
        expect(button.disabled).toBe(true);
        fireEvent.change(screen.getByRole("textbox", { name: "Email or Username" }), {
            target: { value: " test@example.com " },
        });
        fireEvent.click(button);
        await waitFor(() =>
            expect(authApi.forgotPassword).toHaveBeenCalledWith("test@example.com"),
        );
        expect((await screen.findByRole("status")).textContent).toContain("If an account matches");
    });
    it("does not claim that a message was sent when SMTP is unavailable", async () => {
        authApi.forgotPassword.mockRejectedValue(
            new Error("Password recovery is temporarily unavailable"),
        );
        show();
        fireEvent.change(screen.getByRole("textbox"), { target: { value: "demo_user" } });
        fireEvent.click(screen.getByRole("button", { name: "Reset your password" }));
        expect((await screen.findByRole("alert")).textContent).toContain("temporarily unavailable");
        expect(screen.queryByRole("status")).toBeNull();
    });
});
