export const REST_IMAGE_TRANSFORM = Object.freeze({ scale: 1, x: 0, y: 0, active: false });

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Управляет одним жестом; после pinch или cancel свайп невозможен до отпускания всех пальцев. */
export function createPostImageGesture() {
    const pointers = new Map();
    let mode = "idle";
    let origin;
    let bounds;
    let canDismiss = false;
    let pinch;

    function result(transform = REST_IMAGE_TRANSFORM, scrollDelta = 0, dismiss = false) {
        return { transform, scrollDelta, dismiss };
    }

    function reset() {
        pointers.clear();
        mode = "idle";
        origin = bounds = pinch = undefined;
        canDismiss = false;
        return result();
    }

    function start(id, point, imageBounds, dismissAtTop) {
        if (pointers.has(id)) return null;
        pointers.set(id, point);
        if (pointers.size === 1) {
            origin = point;
            bounds = imageBounds;
            canDismiss = dismissAtTop;
            mode = "pending";
        } else if (pointers.size === 2 && mode !== "blocked") {
            const [a, b] = pointers.values();
            bounds = imageBounds;
            pinch = { distance: Math.max(1, distance(a, b)), center: midpoint(a, b) };
            mode = "pinch";
        } else {
            mode = "blocked";
        }
        return result();
    }

    function move(id, point) {
        const previous = pointers.get(id);
        if (!previous) return null;
        pointers.set(id, point);
        if (mode === "pinch" && pointers.size === 2) {
            const [a, b] = pointers.values();
            const scale = clamp(distance(a, b) / pinch.distance, 1, 3);
            const center = midpoint(a, b);
            // Сохраняем точку изображения между пальцами и ограничиваем перемещение его краями.
            const x = clamp(
                center.x - bounds.left - (pinch.center.x - bounds.left) * scale,
                bounds.width * (1 - scale),
                0,
            );
            const y = clamp(
                center.y - bounds.top - (pinch.center.y - bounds.top) * scale,
                bounds.height * (1 - scale),
                0,
            );
            return result({ scale, x, y, active: true });
        }
        if (pointers.size !== 1 || mode === "blocked") return result();
        const dx = point.x - origin.x;
        const dy = point.y - origin.y;
        if (mode === "pending" && Math.hypot(dx, dy) >= 12) {
            if (Math.abs(dx) >= Math.abs(dy)) mode = "blocked";
            else mode = canDismiss && dy > 0 ? "swipe" : "scroll";
        }
        // Вверх по фото или при прокрученном диалоге продолжаем прокрутку содержимого.
        if (mode === "scroll") return result(REST_IMAGE_TRANSFORM, previous.y - point.y);
        return result();
    }

    function end(id, point, canceled = false) {
        if (!pointers.has(id)) return null;
        const finalMove = !canceled && point ? move(id, point) : null;
        const last = pointers.get(id);
        const dx = last.x - origin.x;
        const dy = last.y - origin.y;
        const threshold = clamp(bounds.height * 0.2, 90, 150);
        const dismiss =
            !canceled &&
            mode === "swipe" &&
            pointers.size === 1 &&
            dy >= threshold &&
            dy > Math.abs(dx) * 1.5;
        pointers.delete(id);
        if (!pointers.size) reset();
        else mode = "blocked";
        return result(REST_IMAGE_TRANSFORM, finalMove?.scrollDelta ?? 0, dismiss);
    }

    return { start, move, end, reset };
}
