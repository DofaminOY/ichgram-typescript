import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

describe("full name cooldown", () => {
    const originalShow = HTMLDialogElement.prototype.showModal;
    const originalClose = HTMLDialogElement.prototype.close;

    beforeEach(() => {
        HTMLDialogElement.prototype.showModal = function () {
            this.setAttribute("open", "");
        };
        HTMLDialogElement.prototype.close = function () {
            this.removeAttribute("open");
        };
    });

    afterEach(() => {
        cleanup();
        HTMLDialogElement.prototype.showModal = originalShow;
        HTMLDialogElement.prototype.close = originalClose;
        vi.useRealTimers();
    });

    it("shows the warning and sends only a changed trimmed full name", async () => {
        const save = vi.fn().mockResolvedValue({});
        render(<EditProfileForm profile={profile} onSave={save} />);
        expect(screen.getByText(/only once every 15 days/)).toBeTruthy();
        expect(screen.getByLabelText("Full name").value).toBe("Owner Name");
        fireEvent.change(screen.getByLabelText("Full name"), {
            target: { value: "  Нове ім’я  " },
        });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        const dialog = screen.getByRole("dialog", { name: "Change your full name?" });
        expect(within(dialog).getByText("Owner Name")).toBeTruthy();
        expect(within(dialog).getByText("Нове ім’я")).toBeTruthy();
        expect(save).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Confirm change" }));
        await waitFor(() =>
            expect(save).toHaveBeenCalledWith({
                username: "owner",
                fullName: "Нове ім’я",
                website: "",
                bio: "",
                image: null,
            }),
        );
    });

    it("locks only the full name and permits editing the username and bio", async () => {
        const save = vi.fn().mockResolvedValue({});
        render(
            <EditProfileForm
                profile={{
                    ...profile,
                    fullNameChangeAvailableAt: new Date(Date.now() + 86400000).toISOString(),
                }}
                onSave={save}
            />,
        );
        expect(screen.getByLabelText("Full name").disabled).toBe(true);
        expect(screen.getByText(/change your full name again on/)).toBeTruthy();
        expect(screen.getByLabelText("Username").disabled).toBe(false);
        fireEvent.change(screen.getByLabelText("About"), { target: { value: "New bio" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() =>
            expect(save).toHaveBeenCalledWith({
                username: "owner",
                website: "",
                bio: "New bio",
                image: null,
            }),
        );
    });

    it("permits an expired cooldown and rejects empty or overly long names", () => {
        const save = vi.fn();
        render(
            <EditProfileForm
                profile={{
                    ...profile,
                    fullNameChangeAvailableAt: new Date(Date.now() - 1000).toISOString(),
                }}
                onSave={save}
            />,
        );
        const input = screen.getByLabelText("Full name");
        expect(input.disabled).toBe(false);
        for (const value of [" ", "x".repeat(81)]) {
            fireEvent.change(input, { target: { value } });
            fireEvent.click(screen.getByRole("button", { name: "Save" }));
            expect(screen.getByRole("alert").textContent).toContain("1–80 characters");
        }
        expect(save).not.toHaveBeenCalled();
    });

    it("unlocks the full name when the cooldown expires while the form is open", () => {
        vi.useFakeTimers();
        try {
            render(
                <EditProfileForm
                    profile={{
                        ...profile,
                        fullNameChangeAvailableAt: new Date(Date.now() + 1000).toISOString(),
                    }}
                    onSave={vi.fn()}
                />,
            );
            expect(screen.getByLabelText("Full name").disabled).toBe(true);
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            expect(screen.getByLabelText("Full name").disabled).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it("shows a server cooldown conflict without discarding other unsaved fields", async () => {
        const save = vi
            .fn()
            .mockRejectedValue({
                fields: { fullName: "You can change your full name again tomorrow." },
            });
        render(<EditProfileForm profile={profile} onSave={save} />);
        fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Another name" } });
        fireEvent.change(screen.getByLabelText("About"), { target: { value: "Unsaved bio" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        fireEvent.click(screen.getByRole("button", { name: "Confirm change" }));
        expect((await screen.findByRole("alert")).textContent).toContain("again tomorrow");
        expect(screen.getByLabelText("About").value).toBe("Unsaved bio");
    });

    it("cancels the confirmation without saving or discarding other edits", () => {
        const save = vi.fn();
        render(<EditProfileForm profile={profile} onSave={save} />);
        fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "New name" } });
        fireEvent.change(screen.getByLabelText("About"), { target: { value: "Draft bio" } });
        const button = screen.getByRole("button", { name: "Save" });
        button.focus();
        fireEvent.click(button);
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(document.activeElement).toBe(button);
        expect(save).not.toHaveBeenCalled();
        expect(screen.getByLabelText("Full name").value).toBe("New name");
        expect(screen.getByLabelText("About").value).toBe("Draft bio");
    });

    it("cancels on the native Escape event without sending a request", () => {
        const save = vi.fn();
        render(<EditProfileForm profile={profile} onSave={save} />);
        fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "New name" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(save).not.toHaveBeenCalled();
    });

    it("does not ask for confirmation for an unchanged name with surrounding spaces", async () => {
        const save = vi.fn().mockResolvedValue({});
        render(<EditProfileForm profile={profile} onSave={save} />);
        fireEvent.change(screen.getByLabelText("Full name"), { target: { value: " Owner Name " } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        await waitFor(() =>
            expect(save).toHaveBeenCalledWith({
                username: "owner",
                website: "",
                bio: "",
                image: null,
            }),
        );
    });

    it("sends only one confirmed request while a save is pending", async () => {
        let resolve;
        const save = vi.fn(
            () =>
                new Promise((done) => {
                    resolve = done;
                }),
        );
        render(<EditProfileForm profile={profile} onSave={save} />);
        fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "New name" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        const confirm = screen.getByRole("button", { name: "Confirm change" });
        act(() => {
            confirm.click();
            confirm.click();
        });
        expect(save).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("button", { name: "Saving..." }).disabled).toBe(true);
        await act(async () => {
            resolve({});
        });
    });

    it("updates remaining minutes and unlocks precisely at the deadline", () => {
        vi.useFakeTimers();
        const start = Date.parse("2026-12-09T00:00:00Z");
        vi.setSystemTime(start);
        render(
            <EditProfileForm
                profile={{
                    ...profile,
                    fullNameChangeAvailableAt: new Date(start + 121000).toISOString(),
                }}
                onSave={vi.fn()}
            />,
        );
        expect(screen.getByText("Available again in 0d 0h 3m")).toBeTruthy();
        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(screen.getByText("Available again in 0d 0h 2m")).toBeTruthy();
        act(() => {
            vi.advanceTimersByTime(60000);
        });
        expect(screen.getByText("Available again in 0d 0h 1m")).toBeTruthy();
        act(() => {
            vi.advanceTimersByTime(59999);
        });
        expect(screen.getByLabelText("Full name").disabled).toBe(true);
        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(screen.getByLabelText("Full name").disabled).toBe(false);
        expect(screen.queryByText(/Available again in/)).toBeNull();
    });

    it("refreshes the countdown after returning to a background tab", () => {
        vi.useFakeTimers();
        const start = Date.parse("2026-12-09T00:00:00Z");
        vi.setSystemTime(start);
        const { unmount } = render(
            <EditProfileForm
                profile={{
                    ...profile,
                    fullNameChangeAvailableAt: new Date(start + 15 * 86400000).toISOString(),
                }}
                onSave={vi.fn()}
            />,
        );
        expect(screen.getByText("Available again in 15d 0h 0m")).toBeTruthy();
        act(() => {
            vi.setSystemTime(start + 86400000 + 3660000);
            window.dispatchEvent(new Event("focus"));
        });
        expect(screen.getByText("Available again in 13d 22h 59m")).toBeTruthy();
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    });
});
