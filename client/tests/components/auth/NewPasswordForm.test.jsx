import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NewPasswordForm } from "../../../src/components/auth/NewPasswordForm";
import { authApi } from "../../../src/api/authApi";

vi.mock("../../../src/api/authApi", () => ({ authApi: { resetPassword: vi.fn() } }));
vi.mock("../../../src/hooks/useAuth", () => ({ useAuth: () => ({ recheckSession: vi.fn() }) }));
const token = "a".repeat(64);
function show(hash = `#token=${token}`) {
    return render(
        <MemoryRouter initialEntries={[`/reset-password/new${hash}`]}>
            <NewPasswordForm />
        </MemoryRouter>,
    );
}
function fill(password, confirm) {
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: password } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: confirm } });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
}

describe("New password", () => {
    beforeEach(() => vi.resetAllMocks());
    it("rejects malformed links before sending a request", () => {
        show("#token=invalid");
        expect(screen.getByRole("heading").textContent).toBe("Invalid or expired link");
        expect(authApi.resetPassword).not.toHaveBeenCalled();
    });
    it("requires matching passwords and sends the token only with valid data", async () => {
        authApi.resetPassword.mockResolvedValue({ success: true });
        show();
        fill("new password", "different password");
        expect((await screen.findByRole("alert")).textContent).toContain("Passwords must match");
        expect(authApi.resetPassword).not.toHaveBeenCalled();
        fill("new password", "new password");
        await waitFor(() =>
            expect(authApi.resetPassword).toHaveBeenCalledWith(token, "new password"),
        );
        expect((await screen.findByRole("status")).textContent).toContain(
            "Your password has been changed",
        );
    });
    it("allows requesting a new link after the server rejects an expired one", async () => {
        authApi.resetPassword.mockRejectedValue({ code: "INVALID_RESET_TOKEN" });
        show();
        fill("new password", "new password");
        expect((await screen.findByRole("alert")).textContent).toContain("expired");
        expect(screen.getByRole("link", { name: "Request a new link" }).getAttribute("href")).toBe(
            "/reset-password",
        );
    });
});
