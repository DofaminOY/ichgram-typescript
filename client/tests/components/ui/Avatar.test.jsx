import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import placeholder from "../../../src/assets/images/avatar-placeholder.svg";
import { Avatar } from "../../../src/components/ui/Avatar";

describe("Avatar", () => {
    it("uses the shared local SVG when the profile has no image", () => {
        render(<Avatar src={null} username="new_user" size={152} />);
        const image = screen.getByRole("img", { name: "Profile photo of @new_user" });
        expect(image.getAttribute("src")).toBe(placeholder);
        expect(image.parentElement.style.getPropertyValue("--avatar-size")).toBe("152px");
    });

    it("uses the server image without modifying its data URL", () => {
        const src = "data:image/png;base64,aGVsbG8=";
        render(<Avatar src={src} username="real_user" />);
        expect(screen.getByRole("img").getAttribute("src")).toBe(src);
    });
});
