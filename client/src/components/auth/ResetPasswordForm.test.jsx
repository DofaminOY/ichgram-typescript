import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ResetPasswordForm } from "./ResetPasswordForm";

describe("Reset password design", () => {
    it("shows the navigation and never pretends to send email", () => {
        render(
            <MemoryRouter>
                <ResetPasswordForm />
            </MemoryRouter>,
        );
        expect(screen.getByRole("link", { name: "Back to login" }).getAttribute("href")).toBe(
            "/login",
        );
        expect(screen.getByRole("link", { name: "Create new account" }).getAttribute("href")).toBe(
            "/register",
        );
        fireEvent.change(screen.getByRole("textbox", { name: "Email or Username" }), {
            target: { value: "test@example.com" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Reset your password" }));
        expect(screen.getByRole("status").textContent).toContain("No email has been sent");
    });
});
