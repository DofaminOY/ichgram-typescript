import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Sidebar } from "../../../src/components/navigation/Sidebar";

vi.mock("../../../src/hooks/useAuth", () => ({
    useAuth: () => ({ user: { username: "demo" }, clearSession: vi.fn() }),
}));

function CurrentPath() {
    return <output data-testid="path">{useLocation().pathname}</output>;
}

describe("ICHgram brand navigation", () => {
    it.each(["/explore", "/messages", "/profile/me"])(
        "returns from %s to Home and closes navigation overlays",
        (path) => {
            const onNavigate = vi.fn();
            render(
                <MemoryRouter initialEntries={[path]}>
                    <Sidebar onNavigate={onNavigate} activeOverlay="search" />
                    <CurrentPath />
                </MemoryRouter>,
            );
            const link = screen.getByRole("link", { name: "ICHgram home" });
            expect(link.getAttribute("href")).toBe("/");
            fireEvent.click(link);
            expect(screen.getByTestId("path").textContent).toBe("/");
            expect(onNavigate).toHaveBeenCalledTimes(1);
        },
    );
});
