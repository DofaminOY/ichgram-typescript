import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import placeholder from "../../../src/assets/images/avatar-placeholder.svg";
import { Avatar } from "../../../src/components/ui/Avatar";

describe("Avatar image resilience", () => {
    it("falls back to the shared local SVG when a server photo fails", () => {
        const broken = "data:image/png;base64,broken";
        const view = render(<Avatar src={broken} username="owner" />);
        const image = screen.getByRole("img", { name: "Profile photo of @owner" });
        expect(image.getAttribute("src")).toBe(broken);
        fireEvent.error(image);
        expect(image.getAttribute("src")).toBe(placeholder);

        const updated = "data:image/png;base64,updated";
        view.rerender(<Avatar src={updated} username="owner" />);
        expect(image.getAttribute("src")).toBe(updated);
    });

    it("allows eager loading for the primary profile avatar", () => {
        render(<Avatar src={null} username="owner" loading="eager" />);
        expect(screen.getByRole("img").getAttribute("loading")).toBe("eager");
    });
});
