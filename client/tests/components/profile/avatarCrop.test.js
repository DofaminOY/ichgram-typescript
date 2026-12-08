import { describe, expect, it } from "vitest";
import { cropGeometry } from "../../../src/components/profile/avatarCrop";

describe("avatar crop geometry", () => {
    it("centers landscape and portrait images without distortion", () => {
        expect(cropGeometry(1200, 800)).toMatchObject({ x: 200, y: 0, size: 800 });
        expect(cropGeometry(800, 1200)).toMatchObject({ x: 0, y: 200, size: 800 });
    });
    it("uses a smaller source area when zooming", () => {
        expect(cropGeometry(1000, 1000, 2)).toMatchObject({ x: 250, y: 250, size: 500 });
    });
    it("clamps the crop to the image edges", () => {
        expect(cropGeometry(1200, 800, 2, { x: -1, y: 2 })).toMatchObject({
            x: 0,
            y: 400,
            size: 400,
        });
        expect(cropGeometry(1200, 800, 2, { x: 2, y: -1 })).toMatchObject({
            x: 800,
            y: 0,
            size: 400,
        });
    });
    it("clamps zoom to its allowed range", () => {
        expect(cropGeometry(800, 800, 0).size).toBe(800);
        expect(cropGeometry(800, 800, 100).size).toBe(200);
    });
    it("rejects invalid source dimensions", () => {
        expect(() => cropGeometry(0, 100)).toThrow();
        expect(() => cropGeometry(100, NaN)).toThrow();
    });
});
