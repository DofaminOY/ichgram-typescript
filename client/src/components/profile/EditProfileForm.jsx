import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "../ui/Avatar";
import { AvatarCropDialog } from "./AvatarCropDialog";
import { Icon } from "../ui/Icon";
import styles from "./EditProfileForm.module.css";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_IMAGES = ["image/jpeg", "image/png", "image/webp"];

/** Округляет остаток вверх, чтобы до окончания срока не показывать ноль минут. */
function formatRemaining(remaining) {
    const minutes = Math.ceil(Math.max(0, remaining) / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const rest = minutes % 60;
    return `${days}d ${hours}h ${rest}m`;
}

/** Подтверждает именно то имя, которое будет отправлено на сервер. */
function FullNameConfirmation({ previousName, nextName, onCancel, onConfirm }) {
    const dialog = useRef(null);
    const cancelButton = useRef(null);
    const titleId = useId();
    const descriptionId = useId();

    useEffect(() => {
        const element = dialog.current;
        const previousFocus = document.activeElement;
        element.showModal();
        cancelButton.current?.focus();
        return () => {
            element.close();
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
                previousFocus.focus();
        };
    }, []);

    return createPortal(
        <dialog
            ref={dialog}
            className={styles.nameDialog}
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            onCancel={(event) => {
                event.preventDefault();
                onCancel();
            }}
        >
            <h2 id={titleId}>Change your full name?</h2>
            <p id={descriptionId}>
                After saving, you cannot change your full name again for 15 days.
            </p>
            <dl className={styles.nameComparison}>
                <div>
                    <dt>Current name</dt>
                    <dd>{previousName || "—"}</dd>
                </div>
                <div>
                    <dt>New name</dt>
                    <dd>{nextName}</dd>
                </div>
            </dl>
            <div className={styles.nameActions}>
                <button ref={cancelButton} type="button" onClick={onCancel}>
                    Cancel
                </button>
                <button type="button" onClick={onConfirm} className={styles.confirmName}>
                    Confirm change
                </button>
            </div>
        </dialog>,
        document.body,
    );
}

/** Редактирует поля из Figma и передаёт кадрированный аватар существующему API. */
export function EditProfileForm({ profile, onSave }) {
    const fileInput = useRef(null);
    const [fields, setFields] = useState({
        username: profile.username,
        fullName: profile.fullName ?? "",
        website: profile.website ?? "",
        bio: profile.bio ?? "",
    });
    const [fileData, setFileData] = useState({ file: null, preview: null });
    const [removePhoto, setRemovePhoto] = useState(false);
    const [cropSource, setCropSource] = useState(null);
    const [pending, setPending] = useState(false);
    const saving = useRef(false);
    const [confirmation, setConfirmation] = useState(null);
    const [error, setError] = useState("");
    const availableAt = Date.parse(profile.fullNameChangeAvailableAt ?? "");
    // Сервер определяет окончательную доступность, даже если часы клиента неверны.
    const [now, setNow] = useState(() => Date.now());
    const nameLocked = availableAt > now;

    useEffect(() => {
        if (!Number.isFinite(availableAt)) return undefined;
        let timer;
        function refreshRemaining() {
            window.clearTimeout(timer);
            const current = Date.now();
            const remaining = availableAt - current;
            setNow(current);
            if (remaining > 0) {
                // Обновляемся на границе отображаемой минуты и точно в момент разблокировки.
                timer = window.setTimeout(refreshRemaining, remaining % 60000 || 60000);
            }
        }
        timer = window.setTimeout(refreshRemaining, 0);
        window.addEventListener("focus", refreshRemaining);
        document.addEventListener("visibilitychange", refreshRemaining);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener("focus", refreshRemaining);
            document.removeEventListener("visibilitychange", refreshRemaining);
        };
    }, [availableAt]);

    useEffect(
        () => () => {
            if (fileData.preview) URL.revokeObjectURL(fileData.preview);
        },
        [fileData.preview],
    );

    useEffect(
        () => () => {
            if (cropSource) URL.revokeObjectURL(cropSource);
        },
        [cropSource],
    );

    /** Проверяет выбранный файл до отправки; сервер сохраняет окончательную проверку. */
    function selectImage(event) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file || pending) return;
        if (!ACCEPTED_IMAGES.includes(file.type)) {
            // Сбрасываем ранее выбранный файл, чтобы не отправить его незаметно.
            setFileData({ file: null, preview: null });
            setError("Choose a JPEG, PNG or WebP image.");
            setCropSource(null);
            return;
        }
        if (file.size > MAX_IMAGE_SIZE) {
            setFileData({ file: null, preview: null });
            setError("Photo must be 5 MB or smaller.");
            setCropSource(null);
            return;
        }
        setError("");
        setCropSource(URL.createObjectURL(file));
    }

    /** Применяет кадр локально; загрузка произойдёт только после Save. */
    function applyCrop(file) {
        setFileData({ file, preview: URL.createObjectURL(file) });
        setRemovePhoto(false);
        setCropSource(null);
    }

    /** Удаление подтверждается только общей кнопкой Save. */
    function togglePhotoRemoval() {
        if (pending || cropSource) return;
        setFileData({ file: null, preview: null });
        setRemovePhoto((current) => !current && Boolean(profile.profileImage));
        setError("");
    }

    /** Сохраняет изменения один раз и отображает ошибки сервера без перезагрузки. */
    function submit(event) {
        event.preventDefault();
        if (saving.current || pending || cropSource || confirmation) return;
        const username = fields.username.trim();
        const fullName = fields.fullName.trim();
        const changedName = !nameLocked && fullName !== (profile.fullName ?? "");
        if (changedName && (Array.from(fullName).length < 1 || Array.from(fullName).length > 80)) {
            setError("Full name must contain 1–80 characters.");
            return;
        }
        const website = fields.website.trim();
        if (!/^[a-z0-9._]{3,30}$/i.test(username)) {
            setError("Username must contain 3–30 letters, digits, dots or underscores.");
            return;
        }
        if (Array.from(fields.bio).length > 150) {
            setError("About must contain at most 150 characters.");
            return;
        }
        if (website) {
            try {
                const url = new URL(website);
                if (!["http:", "https:"].includes(url.protocol)) throw new Error("bad protocol");
            } catch {
                setError("Website must start with https:// or http://.");
                return;
            }
        }

        const payload = {
            username,
            ...(changedName ? { fullName } : {}),
            website,
            bio: fields.bio,
            image: fileData.file,
            ...(removePhoto ? { removePhoto: true } : {}),
        };
        setError("");
        if (changedName) {
            setConfirmation({ previousName: profile.fullName, payload });
        } else {
            void persist(payload);
        }
    }

    /** Защищает от двойной отправки даже до следующего рендера. */
    async function persist(payload) {
        if (saving.current) return;
        saving.current = true;
        setPending(true);
        setError("");
        try {
            await onSave(payload);
        } catch (cause) {
            setError(
                cause?.fields?.fullName ||
                    cause?.fields?.username ||
                    cause?.fields?.website ||
                    cause?.fields?.bio ||
                    cause?.fields?.remove_profile_image ||
                    cause.message ||
                    "Could not save your profile.",
            );
        } finally {
            saving.current = false;
            setPending(false);
        }
    }

    function confirmNameChange() {
        if (!confirmation || saving.current) return;
        const { payload } = confirmation;
        setConfirmation(null);
        void persist(payload);
    }

    return (
        <form className={styles.root} onSubmit={submit} noValidate>
            <div className={styles.photoRow}>
                <Avatar
                    src={removePhoto ? null : fileData.preview || profile.profileImage}
                    username={profile.username}
                    size={56}
                    decorative
                />
                <div className={styles.photoText}>
                    <strong>{fields.username}</strong>
                    <span>{profile.fullName}</span>
                </div>
                <input
                    ref={fileInput}
                    className={styles.fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={selectImage}
                    aria-label="Choose profile photo"
                />
                <div className={styles.photoActions}>
                    <button
                        className={styles.newPhoto}
                        type="button"
                        disabled={pending || Boolean(cropSource)}
                        onClick={() => fileInput.current?.click()}
                    >
                        New photo
                    </button>
                    {(profile.profileImage || fileData.file || removePhoto) && (
                        <button
                            className={removePhoto ? styles.undoPhoto : styles.removePhoto}
                            type="button"
                            disabled={pending || Boolean(cropSource)}
                            onClick={togglePhotoRemoval}
                        >
                            {removePhoto ? "Undo removal" : "Remove photo"}
                        </button>
                    )}
                </div>
            </div>
            <label className={styles.field} htmlFor="edit-username">
                <strong>Username</strong>
                <input
                    id="edit-username"
                    value={fields.username}
                    maxLength={30}
                    autoComplete="username"
                    onChange={(event) =>
                        setFields((current) => ({ ...current, username: event.target.value }))
                    }
                />
            </label>
            <div className={styles.field}>
                <label htmlFor="edit-full-name">
                    <strong>Full name</strong>
                </label>
                <input
                    id="edit-full-name"
                    value={fields.fullName}
                    autoComplete="name"
                    maxLength={160}
                    disabled={nameLocked || pending}
                    aria-describedby="edit-full-name-notice"
                    onChange={(event) =>
                        setFields((current) => ({ ...current, fullName: event.target.value }))
                    }
                />
                <p id="edit-full-name-notice" className={styles.nameNotice}>
                    {nameLocked ? (
                        <>
                            You can change your full name again on{" "}
                            {new Date(availableAt).toLocaleString(undefined, {
                                year: "numeric",
                                month: "long",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZoneName: "short",
                            })}
                            .
                        </>
                    ) : (
                        "You can change your full name only once every 15 days. After saving a new name, you cannot change it again during this period."
                    )}
                </p>
                {nameLocked && (
                    <p className={styles.nameRemaining} aria-live="off">
                        Available again in {formatRemaining(availableAt - now)}
                    </p>
                )}
            </div>
            <label className={styles.field} htmlFor="edit-website">
                <strong>Website</strong>
                <span className={styles.websiteField}>
                    <Icon name="website-link" size={12} />
                    <input
                        id="edit-website"
                        type="url"
                        placeholder="https://example.com"
                        value={fields.website}
                        onChange={(event) =>
                            setFields((current) => ({ ...current, website: event.target.value }))
                        }
                    />
                </span>
            </label>
            <label className={styles.field} htmlFor="edit-about">
                <strong id="edit-about-label">About</strong>
                <span className={styles.bioBox}>
                    <textarea
                        id="edit-about"
                        aria-labelledby="edit-about-label"
                        value={fields.bio}
                        rows={3}
                        maxLength={150}
                        onChange={(event) =>
                            setFields((current) => ({ ...current, bio: event.target.value }))
                        }
                    />
                    <span className={styles.counter}>{Array.from(fields.bio).length} / 150</span>
                </span>
            </label>
            {error && (
                <p role="alert" className={styles.error}>
                    {error}
                </p>
            )}
            <button className={styles.save} type="submit" disabled={pending || Boolean(cropSource)}>
                {pending ? "Saving..." : "Save"}
            </button>
            {confirmation && (
                <FullNameConfirmation
                    previousName={confirmation.previousName}
                    nextName={confirmation.payload.fullName}
                    onCancel={() => setConfirmation(null)}
                    onConfirm={confirmNameChange}
                />
            )}
            {cropSource && (
                <AvatarCropDialog
                    key={cropSource}
                    src={cropSource}
                    onCancel={() => setCropSource(null)}
                    onApply={applyCrop}
                />
            )}
        </form>
    );
}
