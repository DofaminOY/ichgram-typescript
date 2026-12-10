import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { createPostImageGesture, REST_IMAGE_TRANSFORM } from "../../src/lib/postImageGesture";

const bounds = { left: 0, top: 0, width: 400, height: 500 };
const point = (x, y) => ({ x, y });
function pinch() {
    const gesture = createPostImageGesture();
    gesture.start(1, point(150, 200), bounds, true);
    gesture.start(2, point(250, 200), bounds, true);
    return gesture;
}

describe("Post image gestures", () => {
    it("scales around the two-finger midpoint and caps scale at three", () => {
        const gesture = pinch();
        gesture.move(1, point(100, 200));
        const result = gesture.move(2, point(300, 200));
        assert.deepEqual(result.transform, { scale: 2, x: -200, y: -200, active: true });
        assert.equal(gesture.move(2, point(900, 200)).transform.scale, 3);
    });
    it("pans within the original image bounds and never scales below one", () => {
        const gesture = pinch();
        gesture.move(1, point(100, 200));
        gesture.move(2, point(300, 200));
        gesture.move(1, point(120, 240));
        const result = gesture.move(2, point(320, 240));
        assert.deepEqual(result.transform, { scale: 2, x: -180, y: -160, active: true });
        const smaller = gesture.move(1, point(310, 240));
        assert.equal(smaller.transform.scale, 1);
        assert.equal(Math.abs(smaller.transform.x), 0);
        assert.equal(Math.abs(smaller.transform.y), 0);
    });
    it("resets immediately when either finger leaves and cannot accidentally dismiss", () => {
        const gesture = pinch();
        gesture.move(2, point(350, 200));
        assert.deepEqual(gesture.end(2, point(350, 200)).transform, REST_IMAGE_TRANSFORM);
        gesture.move(1, point(150, 450));
        assert.equal(gesture.end(1, point(150, 450)).dismiss, false);
        gesture.start(3, point(100, 100), bounds, true);
        assert.equal(gesture.end(3, point(100, 240)).dismiss, true);
    });
    it("dismisses only a deliberate downward swipe from the top", () => {
        const gesture = createPostImageGesture();
        gesture.start(1, point(100, 100), bounds, true);
        assert.equal(gesture.end(1, point(105, 230)).dismiss, true);
        gesture.start(1, point(100, 100), bounds, true);
        assert.equal(gesture.end(1, point(105, 130)).dismiss, false);
        gesture.start(1, point(100, 100), bounds, true);
        assert.equal(gesture.end(1, point(250, 230)).dismiss, false);
    });
    it("allows vertical scrolling instead of dismissing when not at the top or swiping up", () => {
        const gesture = createPostImageGesture();
        gesture.start(1, point(100, 200), bounds, false);
        assert.equal(gesture.move(1, point(100, 240)).scrollDelta, -40);
        assert.equal(gesture.end(1, point(100, 450)).dismiss, false);
        gesture.start(1, point(100, 200), bounds, true);
        assert.equal(gesture.move(1, point(100, 150)).scrollDelta, 50);
        assert.equal(gesture.end(1, point(100, 400)).dismiss, false);
    });
    it("resets on pointer cancellation or an extra finger without closing the post", () => {
        const gesture = pinch();
        gesture.move(2, point(350, 200));
        assert.deepEqual(gesture.end(2, null, true).transform, REST_IMAGE_TRANSFORM);
        assert.equal(gesture.end(1, point(150, 450)).dismiss, false);
        const extra = pinch();
        extra.move(2, point(350, 200));
        assert.deepEqual(
            extra.start(3, point(180, 250), bounds, true).transform,
            REST_IMAGE_TRANSFORM,
        );
        extra.end(3, point(180, 250));
        extra.end(2, point(350, 200));
        assert.equal(extra.end(1, point(150, 450)).dismiss, false);
    });
    it("ignores repeated or unknown pointer events and resets after interruption", () => {
        const gesture = pinch();
        assert.equal(gesture.start(1, point(100, 100), bounds, true), null);
        assert.equal(gesture.move(3, point(100, 100)), null);
        assert.equal(gesture.end(3, point(100, 100)), null);
        assert.deepEqual(gesture.reset().transform, REST_IMAGE_TRANSFORM);
        assert.equal(gesture.end(1, point(150, 450)), null);
    });
});
