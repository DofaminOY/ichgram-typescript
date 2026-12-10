import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PostDetailMedia } from "../../../src/components/posts/PostDetailMedia";

function pointer(target, type, id, x, y, pointerType = "touch") {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
        pointerId: { value: id },
        pointerType: { value: pointerType },
        clientX: { value: x },
        clientY: { value: y },
        button: { value: 0 },
        isPrimary: { value: id === 1 },
    });
    fireEvent(target, event);
}
function setup() {
    const close = vi.fn();
    render(
        <section data-post-scroll>
            <PostDetailMedia src="/test.png" alt="Opened photo" onDismiss={close} />
            <textarea aria-label="Comment" />
        </section>,
    );
    const photo = screen.getByRole("img", { name: "Opened photo" });
    const media = photo.parentElement;
    Object.defineProperties(photo, { offsetWidth: { value: 400 }, offsetHeight: { value: 500 } });
    Object.defineProperties(media, { clientWidth: { value: 400 }, clientHeight: { value: 500 } });
    return { close, photo, media, scroll: media.parentElement };
}
describe("PostDetailMedia", () => {
    it("applies pinch and resets transform on release without calling close", () => {
        const { close, photo, media } = setup();
        pointer(media, "pointerdown", 1, 150, 200);
        pointer(media, "pointerdown", 2, 250, 200);
        pointer(media, "pointermove", 1, 100, 200);
        pointer(media, "pointermove", 2, 300, 200);
        expect(photo.style.transform).toContain("scale(2)");
        expect(media.dataset.gestureActive).toBe("true");
        pointer(media, "pointerup", 2, 300, 200);
        expect(photo.style.transform).toContain("scale(1)");
        expect(media.dataset.gestureActive).toBeUndefined();
        pointer(media, "pointerup", 1, 100, 450);
        expect(close).not.toHaveBeenCalled();
    });
    it("ignores mouse, comment gestures and short touches; closes on a deliberate touch swipe", () => {
        const { close, media } = setup();
        pointer(media, "pointerdown", 1, 100, 100, "mouse");
        pointer(media, "pointerup", 1, 100, 250, "mouse");
        const comment = screen.getByRole("textbox", { name: "Comment" });
        pointer(comment, "pointerdown", 1, 100, 100);
        pointer(comment, "pointerup", 1, 100, 250);
        pointer(media, "pointerdown", 1, 100, 100);
        pointer(media, "pointerup", 1, 100, 120);
        expect(close).not.toHaveBeenCalled();
        pointer(media, "pointerdown", 1, 100, 100);
        pointer(media, "pointermove", 1, 100, 210);
        pointer(media, "pointerup", 1, 100, 240);
        expect(close).toHaveBeenCalledTimes(1);
    });
    it("scrolls a scrolled dialog and handles pointercancel without closing", () => {
        const { close, media, scroll, photo } = setup();
        scroll.scrollTop = 100;
        pointer(media, "pointerdown", 1, 100, 100);
        pointer(media, "pointermove", 1, 100, 150);
        expect(scroll.scrollTop).toBe(50);
        pointer(media, "pointerup", 1, 100, 250);
        expect(close).not.toHaveBeenCalled();
        pointer(media, "pointerdown", 1, 150, 200);
        pointer(media, "pointerdown", 2, 250, 200);
        pointer(media, "pointermove", 2, 350, 200);
        pointer(media, "pointercancel", 2, 350, 200);
        expect(photo.style.transform).toContain("scale(1)");
        pointer(media, "pointerup", 1, 150, 450);
        expect(close).not.toHaveBeenCalled();
    });
});
