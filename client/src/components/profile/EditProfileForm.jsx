import { useEffect, useRef, useState } from "react";
import { Avatar } from "../ui/Avatar";
import { AvatarCropDialog } from "./AvatarCropDialog";
import { Icon } from "../ui/Icon";
import styles from "./EditProfileForm.module.css";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_IMAGES = ["image/jpeg", "image/png", "image/webp"];

/** Редактирует поля из Figma и передаёт кадрированный аватар существующему API. */
export function EditProfileForm({ profile, onSave }) {
    const fileInput = useRef(null);
    const [fields, setFields] = useState({
        username: profile.username,
        website: profile.website ?? "",
        bio: profile.bio ?? "",
    });
    const [fileData, setFileData] = useState({ file: null, preview: null });
    const [removePhoto, setRemovePhoto] = useState(false);
    const [cropSource, setCropSource] = useState(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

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
    async function submit(event) {
        event.preventDefault();
        if (pending || cropSource) return;
        const username = fields.username.trim();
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

        setPending(true);
        setError("");
        try {
            await onSave({
                username,
                website,
                bio: fields.bio,
                image: fileData.file,
                ...(removePhoto ? { removePhoto: true } : {}),
            });
        } catch (cause) {
            setError(
                cause?.fields?.username ||
                    cause?.fields?.website ||
                    cause?.fields?.bio ||
                    cause?.fields?.remove_profile_image ||
                    cause.message ||
                    "Could not save your profile.",
            );
        } finally {
            setPending(false);
        }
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
