import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithStore } from "../helpers/renderWithStore";
import { AuthProvider } from "../../src/app/AuthProvider";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), logout: vi.fn() }));
vi.mock("../../src/api/authApi", () => ({ authApi: mocks }));
vi.mock("../../src/api/httpClient", () => ({ configureSessionRecovery: () => () => {} }));
const sid = "507f1f77bcf86cd799439012";
const token = `header.${btoa(JSON.stringify({ sid }))}.signature`;
const restored = (idle, absolute) => ({
    user: { id: "alice", username: "alice" },
    token,
    sessionId: sid,
    serverNow: 1000,
    idleExpiresAt: 1000 + idle,
    expiresAt: 1000 + absolute,
});
function mount() {
    return renderWithStore(
        <AuthProvider>
            <p>Protected content</p>
        </AuthProvider>,
    );
}
beforeEach(() => {
    mocks.refresh.mockReset();
    mocks.logout.mockReset();
    localStorage.clear();
});

describe("AuthProvider: предупреждение об окончании сессии", () => {
    it("does not show a warning while both deadlines are far away", async () => {
        mocks.refresh.mockResolvedValue(restored(3600000, 604800000));
        mount();
        await screen.findByText("Protected content");
        expect(screen.queryByRole("button", { name: "Stay signed in" })).toBeNull();
        expect(screen.queryByText(/session.*expire/i)).toBeNull();
    });
    it("offers explicit activity near idle expiry and clears warning after extension", async () => {
        mocks.refresh
            .mockResolvedValueOnce(restored(120000, 604800000))
            .mockResolvedValue(restored(3600000, 604800000));
        mount();
        const button = await screen.findByRole("button", { name: "Stay signed in" });
        fireEvent.click(button);
        await waitFor(() =>
            expect(screen.queryByRole("button", { name: "Stay signed in" })).toBeNull(),
        );
        expect(mocks.refresh).toHaveBeenLastCalledWith(token, true, sid);
    });
    it("does not offer an extension near absolute expiry", async () => {
        mocks.refresh.mockResolvedValue(restored(60000, 60000));
        mount();
        await screen.findByText("Your session will expire soon. You will need to sign in again.");
        expect(screen.queryByRole("button", { name: "Stay signed in" })).toBeNull();
    });
});
