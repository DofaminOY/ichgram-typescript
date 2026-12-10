import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResetPasswordForm } from "../../../src/components/auth/ResetPasswordForm";
import { authApi } from "../../../src/api/authApi";

vi.mock("../../../src/api/authApi", () => ({ authApi: { forgotPassword: vi.fn() } }));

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

describe("Password recovery resend cooldown", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.useFakeTimers();
    });
    afterEach(() => vi.useRealTimers());

    it("blocks resubmission for 60 seconds after any accepted request", async () => {
        authApi.forgotPassword.mockResolvedValue({ message: "If an account matches your details" });
        show();
        fireEvent.change(screen.getByRole("textbox"), { target: { value: "demo_user" } });
        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: "Reset your password" }));
        });
        expect(screen.getByRole("button", { name: "Resend in 60s" }).disabled).toBe(true);
        fireEvent.change(screen.getByRole("textbox"), { target: { value: "demo@example.com" } });
        await act(async () => {
            fireEvent.submit(screen.getByRole("button").closest("form"));
        });
        expect(authApi.forgotPassword).toHaveBeenCalledTimes(1);
        act(() => vi.advanceTimersByTime(59000));
        expect(screen.getByRole("button", { name: "Resend in 1s" }).disabled).toBe(true);
        act(() => vi.advanceTimersByTime(1000));
        const button = screen.getByRole("button", { name: "Reset your password" });
        expect(button.disabled).toBe(false);
        await act(async () => fireEvent.click(button));
        expect(authApi.forgotPassword).toHaveBeenLastCalledWith("demo@example.com");
        expect(authApi.forgotPassword).toHaveBeenCalledTimes(2);
    });

    it("honors the server Retry-After on HTTP 429", async () => {
        authApi.forgotPassword.mockRejectedValue(
            Object.assign(new Error("Too many requests"), {
                status: 429,
                retryAfterSeconds: 120,
            }),
        );
        show();
        fireEvent.change(screen.getByRole("textbox"), { target: { value: "demo_user" } });
        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: "Reset your password" }));
        });
        expect(screen.getByRole("alert").textContent).toContain("Too many requests");
        expect(screen.getByRole("button", { name: "Resend in 120s" }).disabled).toBe(true);
        act(() => vi.advanceTimersByTime(120000));
        expect(screen.getByRole("button", { name: "Reset your password" }).disabled).toBe(false);
    });
});
