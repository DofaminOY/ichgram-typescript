import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cropGeometry, createAvatarFile, MAX_AVATAR_ZOOM } from "./avatarCrop";
import styles from "./AvatarCropDialog.module.css";

/** Позволяет выбрать область аватара без изменения исходного файла. */
export function AvatarCropDialog({ src, onCancel, onApply }) {
    const dialog = useRef(null);
    const image = useRef(null);
    const stage = useRef(null);
    const drag = useRef(null);
    const active = useRef(false);
    const busy = useRef(false);
    const titleId = useId();
    const [dimensions, setDimensions] = useState(null);
    const [view, setView] = useState({ zoom: 1, center: { x: 0.5, y: 0.5 } });
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const element = dialog.current;
        const previousFocus = document.activeElement;
        active.current = true;
        element.showModal();
        return () => {
            active.current = false;
            element.close();
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
                previousFocus.focus();
        };
    }, []);

    const crop =
        dimensions && cropGeometry(dimensions.width, dimensions.height, view.zoom, view.center);

    /** Сохраняет фактический размер после декодирования браузером. */
    function loadImage(event) {
        const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
        if (!width || !height || width * height > 40_000_000) {
            setError("Choose an image smaller than 40 megapixels.");
            return;
        }
        setDimensions({ width, height });
    }

    /** Масштабирует относительно выбранного центра, не открывая пустые края. */
    function changeZoom(zoom) {
        if (!dimensions || busy.current) return;
        setView((current) => ({
            zoom,
            center: cropGeometry(dimensions.width, dimensions.height, zoom, current.center).center,
        }));
    }

    /** Перемещает кадр в координатах исходного изображения. */
    function moveBy(dx, dy) {
        if (!dimensions || busy.current) return;
        setView((current) => {
            const old = cropGeometry(
                dimensions.width,
                dimensions.height,
                current.zoom,
                current.center,
            );
            const center = {
                x: old.center.x - (dx * old.size) / dimensions.width,
                y: old.center.y - (dy * old.size) / dimensions.height,
            };
            return {
                ...current,
                center: cropGeometry(dimensions.width, dimensions.height, current.zoom, center)
                    .center,
            };
        });
    }

    /** Pointer Events обеспечивают одинаковое перемещение мышью и пальцем. */
    function startDrag(event) {
        if (!crop || busy.current || !event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }

    function moveDrag(event) {
        const previous = drag.current;
        if (!previous || previous.id !== event.pointerId) return;
        const width = stage.current.getBoundingClientRect().width;
        if (width > 0)
            moveBy((event.clientX - previous.x) / width, (event.clientY - previous.y) / width);
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }

    function endDrag(event) {
        if (drag.current?.id === event.pointerId) drag.current = null;
    }

    /** Стрелки позволяют перемещать фото без мыши. */
    function moveWithKeyboard(event) {
        const step = event.shiftKey ? 0.1 : 0.02;
        const directions = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
        };
        const direction = directions[event.key];
        if (!direction) return;
        event.preventDefault();
        moveBy(...direction);
    }

    /** Возвращает только готовый файл; отправка остаётся в форме профиля. */
    async function apply() {
        if (!crop || busy.current) return;
        busy.current = true;
        setPending(true);
        setError("");
        try {
            const file = await createAvatarFile(image.current, crop);
            if (active.current) onApply(file);
        } catch (cause) {
            if (active.current) setError(cause.message || "Could not crop the photo.");
        } finally {
            busy.current = false;
            if (active.current) setPending(false);
        }
    }

    return createPortal(
        <dialog
            ref={dialog}
            className={styles.dialog}
            aria-labelledby={titleId}
            onCancel={(event) => {
                event.preventDefault();
                if (!busy.current) onCancel();
            }}
        >
            <header className={styles.header}>
                <h2 id={titleId}>Edit profile photo</h2>
            </header>
            <div className={styles.body}>
                <div
                    ref={stage}
                    className={styles.stage}
                    role="group"
                    tabIndex={0}
                    aria-label="Move photo using arrow keys or drag"
                    onPointerDown={startDrag}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    onLostPointerCapture={endDrag}
                    onKeyDown={moveWithKeyboard}
                >
                    <img
                        ref={image}
                        src={src}
                        alt="Photo to crop"
                        draggable={false}
                        onLoad={loadImage}
                        onError={() => setError("Could not open this image. Choose another photo.")}
                        className={styles.image}
                        style={
                            crop
                                ? {
                                      width: `${(dimensions.width / crop.size) * 100}%`,
                                      height: `${(dimensions.height / crop.size) * 100}%`,
                                      left: `${(-crop.x / crop.size) * 100}%`,
                                      top: `${(-crop.y / crop.size) * 100}%`,
                                      visibility: "visible",
                                  }
                                : { visibility: "hidden" }
                        }
                    />
                    <div className={styles.mask} aria-hidden="true" />
                    {!dimensions && !error && (
                        <span className={styles.loading} role="status">
                            Loading photo...
                        </span>
                    )}
                </div>
                <p className={styles.hint}>Drag the photo to position it inside the circle.</p>
                <label className={styles.zoom}>
                    <span>Zoom</span>
                    <input
                        type="range"
                        aria-label="Zoom"
                        min="1"
                        max={MAX_AVATAR_ZOOM}
                        step="0.01"
                        value={view.zoom}
                        disabled={!crop || pending}
                        onChange={(event) => changeZoom(Number(event.target.value))}
                    />
                    <output>{view.zoom.toFixed(2)}×</output>
                </label>
                <button
                    type="button"
                    className={styles.reset}
                    disabled={!crop || pending}
                    onClick={() => setView({ zoom: 1, center: { x: 0.5, y: 0.5 } })}
                >
                    Reset
                </button>
                {error && (
                    <p className={styles.error} role="alert">
                        {error}
                    </p>
                )}
            </div>
            <footer className={styles.actions}>
                <button type="button" disabled={pending} onClick={onCancel}>
                    Cancel
                </button>
                <button
                    type="button"
                    className={styles.apply}
                    disabled={!crop || pending}
                    onClick={apply}
                >
                    {pending ? "Applying..." : "Apply"}
                </button>
            </footer>
        </dialog>,
        document.body,
    );
}
