import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthProvider } from "./AuthProvider";
import { useAuth } from "../hooks/useAuth";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), logout: vi.fn() }));
vi.mock("../api/authApi", () => ({ authApi: mocks }));
vi.mock("../api/httpClient", () => ({ configureSessionRecovery: () => () => {} }));

const sid = "507f1f77bcf86cd799439012";
const token = `header.${btoa(JSON.stringify({ sid }))}.signature`;
const user = { id: "user-1", username: "demo" };
const restored = () => ({
    user,
    token,
    sessionId: sid,
    serverNow: 1000,
    idleExpiresAt: 3601000,
    expiresAt: 604801000,
});

/** Читает контекст так же, как закрытая страница приложения. */
function Consumer() {
    const { user: currentUser, clearSession } = useAuth();
    return (
        <>
            <p>{currentUser?.username ?? "guest"}</p>
            <button type="button" onClick={() => void clearSession()}>
                Logout
            </button>
        </>
    );
}

describe("AuthProvider: persisted server session", () => {
    beforeEach(() => {
        mocks.refresh.mockReset();
        mocks.logout.mockReset();
        localStorage.clear();
    });

    it("waits for refresh before rendering protected content", async () => {
        let finish;
        mocks.refresh.mockReturnValue(
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        render(
            <AuthProvider>
                <Consumer />
            </AuthProvider>,
        );
        expect(screen.getByText("Restoring session...")).toBeTruthy();
        expect(screen.queryByText("guest")).toBeNull();
        finish(restored());
        await screen.findByText("demo");
        expect(mocks.refresh).toHaveBeenCalledWith(null, false, null);
        expect(localStorage.getItem("token")).toBeNull();
    });

    it("shows guest only after the server rejects the session", async () => {
        mocks.refresh.mockRejectedValue({ status: 401 });
        render(
            <AuthProvider>
                <Consumer />
            </AuthProvider>,
        );
        await screen.findByText("guest");
    });

    it("does not treat network errors as logout and allows retry", async () => {
        mocks.refresh.mockRejectedValueOnce({ status: 0 }).mockResolvedValueOnce(restored());
        render(
            <AuthProvider>
                <Consumer />
            </AuthProvider>,
        );
        await screen.findByRole("alert");
        expect(screen.queryByText("guest")).toBeNull();
        fireEvent.click(screen.getByText("Retry"));
        await screen.findByText("demo");
    });

    it("logs out only after the server confirms revocation", async () => {
        mocks.refresh.mockResolvedValue(restored());
        mocks.logout.mockResolvedValue({ success: true });
        render(
            <AuthProvider>
                <Consumer />
            </AuthProvider>,
        );
        await screen.findByText("demo");
        fireEvent.click(screen.getByText("Logout"));
        await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1));
        await screen.findByText("guest");
    });
});
