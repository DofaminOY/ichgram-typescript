import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationActions } from "../../../src/components/messages/ConversationActions";

// jsdom не реализует весь API модального dialog.
beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function () {
        this.removeAttribute("open");
    };
});
function open(onDelete) {
    render(<ConversationActions username="alice" onDelete={onDelete} />);
    fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
}
describe("conversation deletion actions", () => {
    it("requires explicit confirmation and sends the selected private scope", async () => {
        const remove = vi.fn().mockResolvedValue(undefined);
        open(remove);
        fireEvent.click(screen.getByRole("button", { name: "Delete for me" }));
        expect(screen.getByText(/other person keeps their copy/)).toBeTruthy();
        expect(remove).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
        await waitFor(() => expect(remove).toHaveBeenCalledWith("me"));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });
    it("explains deletion for everyone and allows cancellation without deleting", () => {
        const remove = vi.fn();
        open(remove);
        fireEvent.click(screen.getByRole("button", { name: "Delete for everyone" }));
        expect(screen.getByText(/permanently deleted for both/)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(remove).not.toHaveBeenCalled();
        expect(screen.queryByRole("dialog")).toBeNull();
    });
    it("shows server errors without pretending deletion succeeded", async () => {
        const remove = vi.fn().mockRejectedValue(new Error("Network error"));
        open(remove);
        fireEvent.click(screen.getByRole("button", { name: "Delete for everyone" }));
        fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
        expect((await screen.findByRole("alert")).textContent).toBe("Network error");
        expect(remove).toHaveBeenCalledWith("everyone");
        expect(screen.getByRole("dialog")).toBeTruthy();
    });
});
