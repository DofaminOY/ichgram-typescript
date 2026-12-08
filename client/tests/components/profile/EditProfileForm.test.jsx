import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import placeholder from "../../../src/assets/images/avatar-placeholder.svg";
import { EditProfileForm } from "../../../src/components/profile/EditProfileForm";

const profile = {
    id: "507f1f77bcf86cd799439011",
    username: "owner",
    fullName: "Owner Name",
    website: null,
    bio: "",
    profileImage: null,
};

describe("EditProfileForm", () => {
    it("previews removal and persists it only after Save", async () => {
        const save = vi.fn().mockResolvedValue({});
        const { container } = render(
            <EditProfileForm profile={{ ...profile, profileImage: "/old.png" }} onSave={save} />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
        expect(container.querySelector("img").getAttribute("src")).toBe(placeholder);
        expect(save).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() =>
            expect(save).toHaveBeenCalledWith({
                username: "owner",
                website: "",
                bio: "",
                image: null,
                removePhoto: true,
            }),
        );
    });

    it("undoes removal without sending a delete flag", () => {
        const save = vi.fn().mockResolvedValue({});
        const { container } = render(
            <EditProfileForm profile={{ ...profile, profileImage: "/old.png" }} onSave={save} />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
        fireEvent.click(screen.getByRole("button", { name: "Undo removal" }));
        expect(container.querySelector("img").getAttribute("src")).toBe("/old.png");
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith({ username: "owner", website: "", bio: "", image: null });
    });

    it("does not offer removal when no photo exists", () => {
        render(<EditProfileForm profile={profile} onSave={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();
    });

    it("retains the pending removal when the server rejects Save", async () => {
        const save = vi.fn().mockRejectedValue(new Error("Could not save"));
        const { container } = render(
            <EditProfileForm profile={{ ...profile, profileImage: "/old.png" }} onSave={save} />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect((await screen.findByRole("alert")).textContent).toContain("Could not save");
        expect(container.querySelector("img").getAttribute("src")).toBe(placeholder);
        expect(screen.getByRole("button", { name: "Undo removal" }).disabled).toBe(false);
    });

    it("sends profile fields without requiring an uploaded photo", async () => {
        const save = vi.fn().mockResolvedValue({});
        render(<EditProfileForm profile={profile} onSave={save} />);
        fireEvent.change(screen.getByLabelText("About"), { target: { value: "New biography" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith({
            username: "owner",
            website: "",
            bio: "New biography",
            image: null,
        });
    });

    it("keeps the website label and editable value alongside the icon", () => {
        const { container } = render(
            <EditProfileForm
                profile={{ ...profile, website: "https://example.com" }}
                onSave={vi.fn()}
            />,
        );
        expect(screen.getByLabelText("Website").value).toBe("https://example.com");
        expect(container.querySelector('[data-icon="website-link"]')).not.toBeNull();
    });

    it("rejects an invalid website before calling the API", () => {
        const save = vi.fn();
        render(<EditProfileForm profile={profile} onSave={save} />);
        fireEvent.change(screen.getByLabelText("Website"), {
            target: { value: "javascript:alert(1)" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(screen.getByRole("alert").textContent).toContain("Website must start");
        expect(save).not.toHaveBeenCalled();
    });
});
