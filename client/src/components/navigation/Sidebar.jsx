import { Link, NavLink } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { MessageNavIcon } from "./MessageNavIcon";
import { NotificationNavIcon } from "./NotificationNavIcon";
import { LogoutButton } from "../auth/LogoutButton";
import logo from "../../assets/brand/ichgram-logo.webp";
import styles from "./Sidebar.module.css";

/** Отрисовывает ссылку с векторной иконкой и правильным активным состоянием. */
function SidebarLink({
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
            className={({ isActive }) => (isActive && !activeOverlay ? styles.active : styles.item)}
            aria-label={
                label === "Messages" && unreadCount > 0 ? `Messages, ${unreadCount} unread` : label
            }
        >
            {({ isActive }) => (
                <>
                    {children ||
                        (icon === "messages" ? (
                            <MessageNavIcon
                                name={isActive && !activeOverlay ? selectedIcon : icon}
                                count={unreadCount}
                            />
                        ) : (
                            <Icon name={isActive && !activeOverlay ? selectedIcon : icon} />
                        ))}
                    <span className={styles.label}>{label}</span>
                </>
            )}
        </NavLink>
    );
}

/** Сохраняет маршруты и действия Sidebar, заменяя временные буквы SVG-иконками Figma. */
export function Sidebar({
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
        <aside className={styles.sidebar} aria-label="Primary navigation">
            <Link to="/" onClick={onNavigate} className={styles.logo} aria-label="ICHgram home">
                <img className={styles.logoImage} src={logo} alt="ICHgram" />
            </Link>
            <nav className={styles.nav}>
                <SidebarLink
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
                    <span className={styles.label}>Search</span>
                </button>
                <SidebarLink
                    activeOverlay={activeOverlay}
                    onNavigate={onNavigate}
                    to="/explore"
                    label="Explore"
                    icon="explore"
                    selectedIcon="explore-filled"
                />
                <SidebarLink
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
                    <span className={styles.label}>Notifications</span>
                </button>
                <button
                    type="button"
                    className={styles.item}
                    onClick={onCreate}
                    aria-label="Create post"
                >
                    <Icon name="create" />
                    <span className={styles.label}>Create</span>
                </button>
                <div className={styles.profileGroup}>
                    <SidebarLink
                        activeOverlay={activeOverlay}
                        onNavigate={onNavigate}
                        to="/profile/me"
                        label="Profile"
                    >
                        <Avatar
                            src={user?.profileImage}
                            username={user?.username}
                            size={24}
                            decorative
                        />
                    </SidebarLink>
                    <LogoutButton className={styles.item} labelClassName={styles.label} />
                </div>
            </nav>
        </aside>
    );
}
