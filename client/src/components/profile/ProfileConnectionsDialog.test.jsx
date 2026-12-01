import { fireEvent, screen } from "@testing-library/react";
import { renderWithStore as render } from "../../test/renderWithStore";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getConnections: vi.fn() }));
vi.mock("../../api/followsApi", () => ({ followsApi: mocks }));
vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ token: "jwt" }) }));
vi.mock("../../api/storiesApi", () => ({
    storiesApi: { list: vi.fn().mockResolvedValue({ groups: [] }) },
}));
import { ProfileHeader } from "./ProfileHeader";

describe("Profile details", () => {
    it("expands a long bio and loads followers from the server", async () => {
        const bio = "A".repeat(150);
        mocks.getConnections.mockResolvedValue({
            data: { followers: [{ id: "u2", username: "alice", fullName: "Alice" }] },
            meta: { hasMore: false },
        });
        render(
            <MemoryRouter>
                <ProfileHeader
                    profile={{ id: "u1", username: "owner", bio }}
                    counts={{ followers: 1 }}
                    isSelf
                />
            </MemoryRouter>,
        );
        fireEvent.click(screen.getByRole("button", { name: "more" }));
        expect(screen.getByText(bio, { exact: false })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "View followers" }));
        expect((await screen.findByRole("link", { name: /alice/i })).getAttribute("href")).toBe(
            "/profile/u2",
        );
        expect(mocks.getConnections).toHaveBeenCalledWith("u1", "followers", 1, "jwt");
        fireEvent.click(screen.getByRole("button", { name: "Close connections" }));
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});
