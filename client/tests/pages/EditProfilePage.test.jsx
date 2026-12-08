import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithStore as render } from "../helpers/renderWithStore";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
    user: { id: "507f1f77bcf86cd799439011", username: "owner" },
    token: "jwt",
    setSession: vi.fn(),
    navigate: vi.fn(),
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
}));

vi.mock("react-router", async (original) => ({
    ...(await original()),
    useNavigate: () => mock.navigate,
}));
vi.mock("../../src/hooks/useAuth", () => ({
    useAuth: () => ({ user: mock.user, token: mock.token, setSession: mock.setSession }),
}));
vi.mock("../../src/api/usersApi", () => ({
    usersApi: { getProfile: mock.getProfile, updateProfile: mock.updateProfile },
}));

import { EditProfilePage } from "../../src/pages/EditProfilePage";

const profile = {
    id: "507f1f77bcf86cd799439011",
    username: "owner",
    fullName: "Name",
    bio: "",
    website: null,
    profileImage: null,
};

describe("EditProfilePage", () => {
    beforeEach(() => {
        mock.getProfile.mockReset();
        mock.updateProfile.mockReset();
        mock.setSession.mockReset();
        mock.navigate.mockReset();
    });

    it("updates the Redux session with a null avatar after removal", async () => {
        mock.getProfile.mockResolvedValue({ user: { ...profile, profileImage: "/old.png" } });
        mock.updateProfile.mockResolvedValue({ user: profile });
        render(<EditProfilePage />);
        fireEvent.click(await screen.findByRole("button", { name: "Remove photo" }));
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() =>
            expect(mock.setSession).toHaveBeenCalledWith({ ...mock.user, ...profile }, "jwt"),
        );
        expect(mock.updateProfile).toHaveBeenCalledWith(
            { username: "owner", website: "", bio: "", image: null, removePhoto: true },
            "jwt",
        );
        expect(mock.navigate).toHaveBeenCalledWith("/profile/me");
    });

    it("saves through the existing API and refreshes Redux auth state", async () => {
        mock.getProfile.mockResolvedValue({ user: profile });
        mock.updateProfile.mockResolvedValue({ user: { ...profile, username: "new_owner" } });
        render(<EditProfilePage />);
        fireEvent.change(await screen.findByLabelText("Username"), {
            target: { value: "new_owner" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() =>
            expect(mock.setSession).toHaveBeenCalledWith(
                { ...mock.user, ...profile, username: "new_owner" },
                "jwt",
            ),
        );
        expect(mock.navigate).toHaveBeenCalledWith("/profile/me");
        expect(mock.updateProfile).toHaveBeenCalledWith(
            { username: "new_owner", website: "", bio: "", image: null },
            "jwt",
        );
    });
});
