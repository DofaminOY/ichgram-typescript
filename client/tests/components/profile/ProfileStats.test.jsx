import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProfileStats } from "../../../src/components/profile/ProfileStats";

describe("ProfileStats", () => {
    it("shows real zeros for a new account", () => {
        render(<ProfileStats counts={{ posts: 0, followers: 0, following: 0 }} />);
        expect(screen.getAllByText("0")).toHaveLength(3);
        expect(screen.getByText("followers")).toBeTruthy();
    });
});
