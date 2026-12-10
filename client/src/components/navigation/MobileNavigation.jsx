import { NavLink } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { MessageNavIcon } from "./MessageNavIcon";
import { NotificationNavIcon } from "./NotificationNavIcon";
import styles from "./MobileNavigation.module.css";

/** Сохраняет доступное название при отображении только иконки. */
function MobileLink({
    to,
    label,
    icon,
    selectedIcon = icon,
    unreadCount = 0,
    end = false,
    children,
    onNavigate,
    activeOverlay,
}) {
    return (
        <NavLink
            to={to}
            end={end}
            onClick={onNavigate}
            aria-label={
                label === "Messages" && unreadCount > 0 ? `Messages, ${unreadCount} unread` : label
            }
            className={({ isActive }) => (isActive && !activeOverlay ? styles.active : styles.item)}
        >
            {({ isActive }) =>
                children ||
                (icon === "messages" ? (
                    <MessageNavIcon
                        name={isActive && !activeOverlay ? selectedIcon : icon}
                        count={unreadCount}
                    />
                ) : (
                    <Icon name={isActive && !activeOverlay ? selectedIcon : icon} />
                ))
            }
        </NavLink>
    );
}

/** Показывает мобильную навигацию с теми же SVG и без текстовых заглушек. */
export function MobileNavigation({
    onSearch,
    onNotifications,
    onCreate,
    activeOverlay,
    onNavigate,
    unreadCount = 0,
    hasUnreadNotifications = false,
}) {
    const { user } = useAuth();
    const notificationDot = hasUnreadNotifications && activeOverlay !== "notifications";

    return (
        <nav className={styles.nav} aria-label="Mobile navigation">
            <MobileLink
                activeOverlay={activeOverlay}
                onNavigate={onNavigate}
                to="/"
                end
                label="Home"
                icon="home"
                selectedIcon="home-filled"
            />
            <button
                type="button"
                className={activeOverlay === "search" ? styles.active : styles.item}
                onClick={onSearch}
                aria-label="Search"
                aria-expanded={activeOverlay === "search"}
            >
                <Icon name={activeOverlay === "search" ? "search-filled" : "search"} />
            </button>
            <MobileLink
                activeOverlay={activeOverlay}
                onNavigate={onNavigate}
                to="/explore"
                label="Explore"
                icon="explore"
                selectedIcon="explore-filled"
            />
            <MobileLink
                activeOverlay={activeOverlay}
                onNavigate={onNavigate}
                to="/messages"
                label="Messages"
                unreadCount={unreadCount}
                icon="messages"
                selectedIcon="messages-filled"
            />
            <button
                type="button"
                className={activeOverlay === "notifications" ? styles.active : styles.item}
                aria-expanded={activeOverlay === "notifications"}
                onClick={onNotifications}
                aria-label={notificationDot ? "Notifications, unread" : "Notifications"}
            >
                <NotificationNavIcon
                    active={activeOverlay === "notifications"}
                    unread={notificationDot}
                />
            </button>
            <button
                type="button"
                className={styles.item}
                onClick={onCreate}
                aria-label="Create post"
            >
                <Icon name="create" />
            </button>
            <MobileLink
                activeOverlay={activeOverlay}
                onNavigate={onNavigate}
                to="/profile/me"
                label="Profile"
            >
                <Avatar src={user?.profileImage} username={user?.username} size={24} decorative />
            </MobileLink>
        </nav>
    );
}
