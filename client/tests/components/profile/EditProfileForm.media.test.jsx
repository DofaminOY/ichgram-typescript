import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditProfileForm } from "../../../src/components/profile/EditProfileForm";
import { createAvatarFile } from "../../../src/components/profile/avatarCrop";

vi.mock("../../../src/components/profile/avatarCrop", async (importOriginal) => ({
    ...(await importOriginal()),
    createAvatarFile: vi.fn(),
}));

const profile = {
    username: "owner",
    fullName: "Owner Name",
    website: "",
    bio: "",
    profileImage: null,
};
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
const originalShow = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;

beforeEach(() => {
    let counter = 0;
    Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        writable: true,
        value: vi.fn(() => `blob:preview-${++counter}`),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        writable: true,
        value: vi.fn(),
    });
    HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function () {
        this.removeAttribute("open");
    };
});

afterEach(() => {
    cleanup();
    Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        writable: true,
        value: originalCreate,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        writable: true,
        value: originalRevoke,
    });
    HTMLDialogElement.prototype.showModal = originalShow;
    HTMLDialogElement.prototype.close = originalClose;
    vi.clearAllMocks();
});

function choosePhoto() {
    const file = new File(["original"], "original.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Choose profile photo"), { target: { files: [file] } });
    const image = screen.getByAltText("Photo to crop");
    Object.defineProperties(image, {
        naturalWidth: { value: 1200 },
        naturalHeight: { value: 800 },
    });
    fireEvent.load(image);
    return file;
}

describe("EditProfileForm image selection", () => {
    it("replaces a pending removal with a newly cropped photo", async () => {
        const save = vi.fn().mockResolvedValue({});
        const cropped = new File(["crop"], "avatar.png", { type: "image/png" });
        vi.mocked(createAvatarFile).mockResolvedValueOnce(cropped);
        render(
            <EditProfileForm profile={{ ...profile, profileImage: "/old.png" }} onSave={save} />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
        choosePhoto();
        fireEvent.click(screen.getByRole("button", { name: "Apply" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith({
            username: "owner",
            website: "",
            bio: "",
            image: cropped,
        });
    });

    it("discards an unsaved new photo without asking the server to remove a nonexistent photo", async () => {
        const save = vi.fn().mockResolvedValue({});
        vi.mocked(createAvatarFile).mockResolvedValueOnce(
            new File(["crop"], "avatar.png", { type: "image/png" }),
        );
        render(<EditProfileForm profile={profile} onSave={save} />);
        choosePhoto();
        fireEvent.click(screen.getByRole("button", { name: "Apply" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-2");
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith({ username: "owner", website: "", bio: "", image: null });
    });

    it("does not accidentally submit a previously selected photo after an invalid replacement", () => {
        const save = vi.fn().mockResolvedValue({});
        render(<EditProfileForm profile={profile} onSave={save} />);
        choosePhoto();
        expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
        fireEvent.change(screen.getByLabelText("Choose profile photo"), {
            target: { files: [new File(["oops"], "bad.txt", { type: "text/plain" })] },
        });
        expect(screen.getByRole("alert").textContent).toContain("Choose a JPEG");
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith(expect.objectContaining({ image: null }));
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
    });

    it("applies the crop locally and submits only the cropped file after Save", async () => {
        const save = vi.fn().mockResolvedValue({});
        const cropped = new File(["crop"], "avatar.png", { type: "image/png" });
        vi.mocked(createAvatarFile).mockResolvedValueOnce(cropped);
        render(<EditProfileForm profile={profile} onSave={save} />);
        const original = choosePhoto();
        expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
        fireEvent.change(screen.getByRole("slider", { name: /zoom/i }), { target: { value: "2" } });
        fireEvent.click(screen.getByRole("button", { name: "Apply" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(createAvatarFile).toHaveBeenCalledWith(
            expect.any(HTMLImageElement),
            expect.objectContaining({ size: 400 }),
        );
        expect(save).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith(expect.objectContaining({ image: cropped }));
        expect(save.mock.calls[0][0].image).not.toBe(original);
    });

    it("cancels a new crop without uploading the original", () => {
        const save = vi.fn().mockResolvedValue({});
        render(<EditProfileForm profile={profile} onSave={save} />);
        choosePhoto();
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(save).toHaveBeenCalledWith(expect.objectContaining({ image: null }));
    });
});
