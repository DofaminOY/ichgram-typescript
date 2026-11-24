import { useCallback, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { Avatar } from "../ui/Avatar";
import { useStories } from "./useStories";
import { storyRing } from "./storyState";
import { StoryViewer } from "./StoryViewer";
import { StoryComposer } from "./StoryComposer";
import styles from "./Stories.module.css";

/** Общая логика открытия истории и редактора для ленты и профиля. */
function useStorySurface(token, authorId) {
    const data = useStories(token, authorId);
    const { refresh } = data;
    const [selection, setSelection] = useState(null);
    const [composerKey, setComposerKey] = useState(null);
    const closeViewer = useCallback(() => {
        setSelection(null);
        refresh();
    }, [refresh]);
    const closeComposer = useCallback(() => setComposerKey(null), []);
    const created = useCallback(() => {
        setComposerKey(null);
        refresh();
    }, [refresh]);
    return {
        ...data,
        selection: selection && selection.token === token ? selection.group : null,
        composer: composerKey === token && Boolean(token),
        open: (group) => setSelection({ token, group }),
        add: () => setComposerKey(token),
        closeViewer,
        closeComposer,
        created,
    };
}

/** Вспомогательная область диалогов, общая для обеих поверхностей. */
function StoryOverlays({ surface, token, user }) {
    return (
        <>
            {surface.selection && (
                <StoryViewer
                    group={surface.selection}
                    token={token}
                    own={surface.selection.author.id === user?.id}
                    onViewed={surface.markViewed}
                    onDeleted={surface.remove}
                    onClose={surface.closeViewer}
                />
            )}
            {surface.composer && (
                <StoryComposer
                    token={token}
                    onClose={surface.closeComposer}
                    onCreated={surface.created}
                />
            )}
        </>
    );
}

/** Не меняет общий Avatar: кольцо появляется только у активной истории. */
function StoryAvatar({
    author,
    group,
    size,
    onOpen,
    onAdd,
    own,
    large = false,
    avatarClassName = "",
}) {
    const ring = storyRing(group);
    const label = `View stories by @${author.username}`;
    const image = (
        <Avatar
            src={author.profileImage}
            username={author.username}
            size={size}
            className={avatarClassName}
            loading={large ? "eager" : "lazy"}
        />
    );
    return (
        <div className={`${styles.avatarWrap} ${large ? styles.large : ""}`}>
            {ring === "none" ? (
                <div className={styles.ring}>{image}</div>
            ) : (
                <button
                    className={`${styles.ring} ${ring === "new" ? styles.unseen : styles.seen}`}
                    type="button"
                    aria-label={label}
                    onClick={() => onOpen(group)}
                >
                    {image}
                </button>
            )}
            {own && (
                <button className={styles.add} type="button" aria-label="Add story" onClick={onAdd}>
                    +
                </button>
            )}
        </div>
    );
}

/** Лента содержит собственную историю и активные истории подписок. */
export function StoriesTray() {
    const { token, user } = useAuth();
    const surface = useStorySurface(token);
    if (!user || !token) return null;
    const own = surface.groups.find((group) => group.author.id === user.id);
    return (
        <section className={styles.traySection} aria-label="Stories">
            <div className={styles.tray}>
                <div className={styles.trayItem}>
                    <StoryAvatar
                        author={user}
                        group={own}
                        size={58}
                        own
                        onOpen={surface.open}
                        onAdd={surface.add}
                    />
                    <span>Your story</span>
                </div>
                {surface.groups
                    .filter((group) => group.author.id !== user.id)
                    .sort(
                        (a, b) =>
                            Number(storyRing(a) === "viewed") - Number(storyRing(b) === "viewed"),
                    )
                    .map((group) => (
                        <div key={group.author.id} className={styles.trayItem}>
                            <StoryAvatar
                                author={group.author}
                                group={group}
                                size={58}
                                onOpen={surface.open}
                            />
                            <span title={group.author.username}>{group.author.username}</span>
                        </div>
                    ))}
            </div>
            {surface.error && (
                <p className={styles.error} role="alert">
                    {surface.error}{" "}
                    <button type="button" onClick={surface.refresh}>
                        Retry
                    </button>
                </p>
            )}
            <StoryOverlays surface={surface} token={token} user={user} />
        </section>
    );
}

/** В профиле показывает активную историю даже вне списка подписок. */
export function ProfileStoryPortrait({ profile, isSelf, avatarClassName }) {
    const { token, user } = useAuth();
    const surface = useStorySurface(token, profile.id);
    return (
        <>
            <StoryAvatar
                author={profile}
                group={surface.groups[0]}
                size={152}
                large
                avatarClassName={avatarClassName}
                own={isSelf && Boolean(token)}
                onOpen={surface.open}
                onAdd={surface.add}
            />
            <StoryOverlays surface={surface} token={token} user={user} />
        </>
    );
}
