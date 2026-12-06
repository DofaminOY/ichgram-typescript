import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EditProfileForm } from "./EditProfileForm";

const profile = {
    id: "507f1f77bcf86cd799439011",
    username: "owner",
    fullName: "Owner Name",
    website: null,
    bio: "",
    profileImage: null,
};

describe("EditProfileForm", () => {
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
