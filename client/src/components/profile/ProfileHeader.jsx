import { Link } from "react-router";
import { Avatar } from "../ui/Avatar";
import { FollowButton } from "./FollowButton";
import { ProfileStats } from "./ProfileStats";
import styles from "./ProfileHeader.module.css";

/** Собирает шапку собственного и чужого профиля по одной сетке Figma. */
export function ProfileHeader({ profile, counts, isSelf, isFollowing, followPending, onFollow }) {
    const website = typeof profile.website === "string" && /^https?:\/\//i.test(profile.website)
        ? profile.website : null;
    let websiteLabel = website;
    if (website) {
        try { websiteLabel = new URL(website).host + new URL(website).pathname.replace(/\/$/, ""); }
        catch { websiteLabel = website; }
    }

    return (
        <header className={styles.root}>
            <div className={styles.portrait}>
                <Avatar src={profile.profileImage} username={profile.username} size={152} className={styles.avatar} loading="eager" />
            </div>
            <div className={styles.details}>
                <div className={styles.topline}>
                    <h1 className={styles.username}>{profile.username}</h1>
                    <div className={styles.actions}>
                        {isSelf ? (
                            <Link className={styles.secondaryButton} to="/settings/profile">Edit profile</Link>
                        ) : (
                            <>
                                <FollowButton isFollowing={isFollowing} pending={followPending} onClick={onFollow} />
                                <Link className={styles.secondaryButton} to={`/messages/${profile.id}`}>Message</Link>
                            </>
                        )}
                    </div>
                </div>
                <ProfileStats counts={counts} />
                <div className={styles.info}>
                    {profile.fullName && <p className={styles.name}>{profile.fullName}</p>}
                    {profile.bio && <p className={styles.bio}>{profile.bio}</p>}
                    {website && <a className={styles.website} href={website} target="_blank" rel="noopener noreferrer">{websiteLabel}</a>}
                </div>
            </div>
        </header>
    );
}
