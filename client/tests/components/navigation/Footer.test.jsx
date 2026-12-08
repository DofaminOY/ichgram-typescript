import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Footer } from "../../../src/components/navigation/Footer";

/** Проверяет маршруты и повторное использование общих действий оболочки. */
describe("Footer", () => {
    it("renders navigation links and delegates overlay actions", () => {
        const onSearch = vi.fn();
        const onNotifications = vi.fn();
        const onCreate = vi.fn();
        render(
            <MemoryRouter>
                <Footer onSearch={onSearch} onNotifications={onNotifications} onCreate={onCreate} />
            </MemoryRouter>,
        );
        const nav = within(screen.getByRole("navigation", { name: "Footer navigation" }));
        expect(nav.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/");
        expect(nav.getByRole("link", { name: "Explore" }).getAttribute("href")).toBe("/explore");
        expect(nav.getByRole("link", { name: "Messages" }).getAttribute("href")).toBe("/messages");
        fireEvent.click(nav.getByRole("button", { name: "Search" }));
        fireEvent.click(nav.getByRole("button", { name: "Notifications" }));
        fireEvent.click(nav.getByRole("button", { name: "Create" }));
        expect(onSearch).toHaveBeenCalledTimes(1);
        expect(onNotifications).toHaveBeenCalledTimes(1);
        expect(onCreate).toHaveBeenCalledTimes(1);
        expect(screen.getByText("© 2024 ICHgram")).toBeTruthy();
    });
});
