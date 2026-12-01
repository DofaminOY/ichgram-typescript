import { useState } from "react";
import { Link } from "react-router";
import { ProfileStoryPortrait } from "../stories/StorySurfaces";
import { FollowButton } from "./FollowButton";
import { Icon } from "../ui/Icon";
import { ProfileConnectionsDialog } from "./ProfileConnectionsDialog";
import { ProfileStats } from "./ProfileStats";
import styles from "./ProfileHeader.module.css";

/** Собирает шапку собственного и чужого профиля по одной сетке Figma. */
export function ProfileHeader({ profile, counts, isSelf, isFollowing, followPending, onFollow }) {
    const [expandedBio, setExpandedBio] = useState(false);
    const [connections, setConnections] = useState(null);
    const bioChars = Array.from(profile.bio ?? "");
    const longBio = bioChars.length > 120 || (profile.bio ?? "").split("\n").length > 3;
    const compactBio = Array.from((profile.bio ?? "").split("\n").slice(0, 3).join("\n"))
        .slice(0, 120)
        .join("");
    const website =
        typeof profile.website === "string" && /^https?:\/\//i.test(profile.website)
            ? profile.website
            : null;
    let websiteLabel = website;
    if (website) {
        try {
            websiteLabel = new URL(website).host + new URL(website).pathname.replace(/\/$/, "");
        } catch {
            websiteLabel = website;
        }
    }

    return (
        <>
            <header className={styles.root}>
                <div className={styles.portrait}>
                    <ProfileStoryPortrait
                        key={profile.id}
                        profile={profile}
                        isSelf={isSelf}
                        avatarClassName={styles.avatar}
                    />
                </div>
                <div className={styles.details}>
                    <div className={styles.topline}>
                        <h1 className={styles.username}>{profile.username}</h1>
                        <div className={styles.actions}>
                            {isSelf ? (
                                <Link className={styles.secondaryButton} to="/settings/profile">
                                    Edit profile
                                </Link>
                            ) : (
                                <>
                                    <FollowButton
                                        isFollowing={isFollowing}
                                        pending={followPending}
                                        onClick={onFollow}
                                    />
                                    <Link
                                        className={styles.secondaryButton}
                                        to={`/messages/${profile.id}`}
                                    >
                                        Message
                                    </Link>
                                </>
                            )}
                        </div>
                    </div>
                    <ProfileStats counts={counts} onSelect={setConnections} />
                    <div className={styles.info}>
                        {profile.fullName && <p className={styles.name}>{profile.fullName}</p>}
                        {bioChars.length > 0 && (
                            <p className={styles.bio}>
                                {longBio && !expandedBio
                                    ? `${compactBio.trimEnd()}… `
                                    : profile.bio}
                                {longBio && (
                                    <button
                                        type="button"
                                        className={styles.bioToggle}
                                        aria-expanded={expandedBio}
                                        onClick={() => setExpandedBio((old) => !old)}
                                    >
                                        {expandedBio ? " less" : "more"}
                                    </button>
                                )}
                            </p>
                        )}
                        {website && (
                            <a
                                className={styles.website}
                                href={website}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <Icon name="website-link" size={12} />
                                <span>{websiteLabel}</span>
                            </a>
                        )}
                    </div>
                </div>
            </header>
            {connections && (
                <ProfileConnectionsDialog
                    key={`${profile.id}:${connections}`}
                    userId={profile.id}
                    kind={connections}
                    onClose={() => setConnections(null)}
                />
            )}
        </>
    );
}
