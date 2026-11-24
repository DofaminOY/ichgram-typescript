import { NavLink } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import styles from "./Sidebar.module.css";

/** Отрисовывает ссылку с векторной иконкой и правильным активным состоянием. */
function SidebarLink({ to, label, icon, selectedIcon = icon, end = false, children }) {
    return (
        <NavLink
            to={to}
            end={end}
            className={({ isActive }) => isActive ? styles.active : styles.item}
            aria-label={label}
        >
            {({ isActive }) => (
                <>
                    {children || <Icon name={isActive ? selectedIcon : icon} />}
                    <span className={styles.label}>{label}</span>
                </>
            )}
        </NavLink>
    );
}

/** Сохраняет маршруты и действия Sidebar, заменяя временные буквы SVG-иконками Figma. */
export function Sidebar({ onSearch, onNotifications, onCreate }) {
    const { user } = useAuth();

    return (
        <aside className={styles.sidebar} aria-label="Primary navigation">
            <div className={styles.logo}>ICHgram</div>
            <nav className={styles.nav}>
                <SidebarLink to="/" end label="Home" icon="home" selectedIcon="home-filled" />
                <button type="button" className={styles.item} onClick={onSearch} aria-label="Search">
                    <Icon name="search" />
                    <span className={styles.label}>Search</span>
                </button>
                <SidebarLink to="/explore" label="Explore" icon="explore" selectedIcon="explore-filled" />
                <SidebarLink to="/messages" label="Messages" icon="messages" />
                <button type="button" className={styles.item} onClick={onNotifications} aria-label="Notifications">
                    <Icon name="heart" />
                    <span className={styles.label}>Notifications</span>
                </button>
                <button type="button" className={styles.item} onClick={onCreate} aria-label="Create post">
                    <Icon name="create" />
                    <span className={styles.label}>Create</span>
                </button>
                <SidebarLink to="/profile/me" label="Profile">
                    <Avatar src={user?.profileImage} username={user?.username} size={24} decorative />
                </SidebarLink>
            </nav>
        </aside>
    );
}
