import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditProfileForm } from "./EditProfileForm";

const profile = {
    username: "owner", fullName: "Owner Name", website: "", bio: "", profileImage: null,
};
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;

afterEach(() => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: originalCreate });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: originalRevoke });
});

describe("EditProfileForm image selection", () => {
    it("does not accidentally submit a previously selected photo after an invalid replacement", async () => {
        const createObjectURL = vi.fn(() => "blob:preview");
        const revokeObjectURL = vi.fn();
        Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: createObjectURL });
        Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: revokeObjectURL });

        const save = vi.fn().mockResolvedValue({});
        render(<EditProfileForm profile={profile} onSave={save} />);
        const input = screen.getByLabelText("Choose profile photo");
        fireEvent.change(input, { target: { files: [new File(["ok"], "ok.png", { type: "image/png" })] } });
        expect(createObjectURL).toHaveBeenCalledTimes(1);

        fireEvent.change(input, { target: { files: [new File(["oops"], "bad.txt", { type: "text/plain" })] } });
        expect(screen.getByRole("alert").textContent).toContain("Choose a JPEG");
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith(expect.objectContaining({ image: null }));
        expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview");
    });
});
