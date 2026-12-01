import { NavLink } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import logo from "../../assets/brand/ichgram-logo.webp";
import styles from "./Sidebar.module.css";

/** Отрисовывает ссылку с векторной иконкой и правильным активным состоянием. */
function SidebarLink({
    to,
    label,
    icon,
    selectedIcon = icon,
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
            aria-label={label}
        >
            {({ isActive }) => (
                <>
                    {children || <Icon name={isActive && !activeOverlay ? selectedIcon : icon} />}
                    <span className={styles.label}>{label}</span>
                </>
            )}
        </NavLink>
    );
}

/** Сохраняет маршруты и действия Sidebar, заменяя временные буквы SVG-иконками Figma. */
export function Sidebar({ onSearch, onNotifications, onCreate, activeOverlay, onNavigate }) {
    const { user } = useAuth();

    return (
        <aside className={styles.sidebar} aria-label="Primary navigation">
            <img className={styles.logo} src={logo} alt="ICHgram" />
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
                    icon="messages"
                    selectedIcon="messages-filled"
                />
                <button
                    type="button"
                    className={activeOverlay === "notifications" ? styles.active : styles.item}
                    aria-expanded={activeOverlay === "notifications"}
                    onClick={onNotifications}
                    aria-label="Notifications"
                >
                    <Icon
                        name={activeOverlay === "notifications" ? "heart-filled" : "heart"}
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
            </nav>
        </aside>
    );
}
