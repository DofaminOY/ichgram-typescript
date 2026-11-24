import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Icon } from "./Icon";

describe("Icon: a single vector standard", () => {
    it("exposes the original SVG as a CSS mask without making decorative icons focusable", () => {
        const { container } = render(<Icon name="home" />);
        const image = container.querySelector('[data-icon="home"]');
        expect(image).not.toBeNull();
        expect(image.getAttribute("aria-hidden")).toBe("true");
        expect(image.style.getPropertyValue("--icon-size")).toBe("24px");
        expect(image.style.getPropertyValue("--icon-mask")).toContain("url(");
        expect(screen.queryByRole("img")).toBeNull();
    });
    it("supports active/filled states and custom sizes", () => {
        const { container } = render(<Icon name="post-heart-filled" size={20} />);
        expect(
            container
                .querySelector('[data-icon="post-heart-filled"]')
                .style.getPropertyValue("--icon-size"),
        ).toBe("20px");
    });
});
