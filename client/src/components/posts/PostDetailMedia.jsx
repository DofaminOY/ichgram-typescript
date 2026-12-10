import { useEffect, useRef, useState } from "react";
import { createPostImageGesture, REST_IMAGE_TRANSFORM } from "../../lib/postImageGesture";
import styles from "./PostCard.module.css";

/** Жесты работают на открытой фотографии, не меняя размеры карточки или списка комментариев. */
export function PostDetailMedia({ src, alt, onDismiss }) {
    const gesture = useRef(null);
    const photoRef = useRef(null);
    const scrollRef = useRef(null);
    const [transform, setTransform] = useState(REST_IMAGE_TRANSFORM);

    useEffect(() => {
        function reset() {
            gesture.current?.reset();
            setTransform(REST_IMAGE_TRANSFORM);
        }
        window.addEventListener("blur", reset);
        return () => window.removeEventListener("blur", reset);
    }, []);

    function apply(result) {
        if (!result) return;
        setTransform(result.transform);
        if (result.scrollDelta && scrollRef.current)
            scrollRef.current.scrollTop += result.scrollDelta;
        if (result.dismiss && !document.querySelector("[data-post-child]")) onDismiss?.();
    }

    function point(event) {
        return { x: event.clientX, y: event.clientY };
    }

    function begin(event) {
        if (event.pointerType !== "touch" || document.querySelector("[data-post-child]")) return;
        const media = event.currentTarget;
        const photo = photoRef.current;
        if (!photo) return;
        event.preventDefault();
        gesture.current ??= createPostImageGesture();
        const rect = media.getBoundingClientRect();
        // Используем геометрию layout, а не уже масштабированный DOMRect картинки.
        const bounds = {
            left: rect.left + (media.clientWidth - photo.offsetWidth) / 2,
            top: rect.top + (media.clientHeight - photo.offsetHeight) / 2,
            width: photo.offsetWidth,
            height: photo.offsetHeight,
        };
        scrollRef.current = media.closest("[data-post-scroll]") ?? document.scrollingElement;
        apply(
            gesture.current.start(
                event.pointerId,
                point(event),
                bounds,
                Boolean(onDismiss) && (scrollRef.current?.scrollTop ?? 0) <= 1,
            ),
        );
        try {
            media.setPointerCapture?.(event.pointerId);
        } catch {
            // Если браузер уже завершил указатель, не оставляем активный жест.
            apply(gesture.current.end(event.pointerId, null, true));
        }
    }

    function move(event) {
        if (event.pointerType !== "touch") return;
        apply(gesture.current?.move(event.pointerId, point(event)));
    }

    function finish(event, canceled = false) {
        if (!canceled && event.pointerType !== "touch") return;
        apply(gesture.current?.end(event.pointerId, canceled ? null : point(event), canceled));
    }

    return (
        <div
            className={`${styles.media} ${styles.gestureMedia}`}
            data-gesture-active={transform.active ? "true" : undefined}
            onPointerDown={begin}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={(event) => finish(event, true)}
            onLostPointerCapture={(event) => finish(event, true)}
            onPointerLeave={(event) => {
                if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) finish(event, true);
            }}
        >
            <img
                ref={photoRef}
                className={styles.photo}
                src={src}
                alt={alt}
                decoding="async"
                draggable={false}
                style={{
                    transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
                }}
            />
        </div>
    );
}
