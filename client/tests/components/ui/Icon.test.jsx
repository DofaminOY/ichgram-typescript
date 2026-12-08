import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import messagesFilled from "../../../src/assets/icons/messages-filled.svg";
import { Icon } from "../../../src/components/ui/Icon";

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
    it("preserves original colors for a multicolor asset and hides it from assistive technology", () => {
        const { container } = render(<Icon name="messages-filled" />);
        const icon = container.querySelector('img[data-icon="messages-filled"]');
        expect(icon.getAttribute("alt")).toBe("");
        expect(icon.getAttribute("aria-hidden")).toBe("true");
        expect(icon.getAttribute("src")).toBe(messagesFilled);
        expect(screen.queryByRole("img")).toBeNull();
    });
    it("does not render a missing icon or an inherited object property", () => {
        const { container, rerender } = render(<Icon name="not-an-icon" />);
        expect(container.firstChild).toBeNull();
        rerender(<Icon name="toString" />);
        expect(container.firstChild).toBeNull();
    });
});
