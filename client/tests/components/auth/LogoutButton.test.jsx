import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ user: { username: "demo" }, clearSession: vi.fn() }));
vi.mock("../../../src/hooks/useAuth", () => ({ useAuth: () => auth }));
import { LogoutButton } from "../../../src/components/auth/LogoutButton";

describe("LogoutButton", () => {
    beforeEach(() => {
        auth.user = { username: "demo" };
        auth.clearSession.mockReset();
    });

    it("uses server logout once while the request is pending", async () => {
        let finish;
        auth.clearSession.mockReturnValue(
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        const { container } = render(<LogoutButton />);
        const button = screen.getByRole("button", { name: "Log out" });
        expect(container.querySelector('[data-icon="logout"]')).not.toBeNull();
        fireEvent.click(button);
        fireEvent.click(button);
        expect(auth.clearSession).toHaveBeenCalledTimes(1);
        expect(button.disabled).toBe(true);
        expect(button.getAttribute("aria-busy")).toBe("true");
        await act(async () => finish());
        expect(button.disabled).toBe(false);
    });

    it("shows an error and allows retry when the server is unreachable", async () => {
        auth.clearSession.mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce();
        render(<LogoutButton />);
        fireEvent.click(screen.getByRole("button", { name: "Log out" }));
        expect(await screen.findByRole("alert")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Log out" }));
        await waitFor(() => expect(auth.clearSession).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    });

    it("does not render a logout action for a guest", () => {
        auth.user = null;
        render(<LogoutButton />);
        expect(screen.queryByRole("button", { name: "Log out" })).toBeNull();
    });

    it("preserves the existing text-only settings control", () => {
        const { container } = render(<LogoutButton showIcon={false} />);
        expect(screen.getByRole("button", { name: "Log out" })).toBeTruthy();
        expect(container.querySelector('[data-icon="logout"]')).toBeNull();
    });
});
